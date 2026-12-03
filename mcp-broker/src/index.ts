import OAuthProvider, { AuthorizationError, CimdFetchError, OAuthError, authorizationErrorRedirect, getOAuthApi, type OAuthHelpers, type OAuthProviderOptions } from '@cloudflare/workers-oauth-provider';
import { createClient } from '@supabase/supabase-js';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { createMemqServer } from './tools.js';
import { memqViews } from './memqViews.js';
import { siteIconResponse } from './siteIcon.js';
import { consentPage } from './consent.js';
import { coordinatedProductionAllowed, localCimdAllowed, localCoordinatorTestAllowed, validSessionEncryptionKey, validateBrokerRuntime } from './runtime.js';
import { handleConnections } from './connections.js';
import { connectionsCors } from './connectionsCors.js';
import { exchangeUpstream, UpstreamAuthError, type UpstreamSession } from './upstream.js';
import { GrantCoordinator } from './grantCoordinator.js';
import { coordinatedExchange } from './coordinatedExchange.js';
import { authorizedSession } from './authorizedSession.js';
import { localRevocation } from './localRevocationGuard.js';
import { recordIssuedTokens } from './recordIssuedTokens.js';
import { initializeCoordinatedGrant } from './coordinatedGrant.js';
import { AssertionReplay } from './assertionReplay.js';
import { assertionReplayKv } from './assertionReplayKv.js';
import { ConnectionIndex } from './connectionIndex.js';
import { revokeCoordinated } from './revokeConnection.js';
import { coordinateCodeReplay } from './coordinatedCodeReplay.js';
import { replayCleanupBarrier } from './replayCleanupBarrier.js';
import { coordinatedBoundRefresh } from './coordinatedBoundRefresh.js';
import { refreshRequest, type RefreshRequest } from './refreshRequest.js';
import { verifiedGrant } from './verifiedGrant.js';
import { oauthRequestTooLarge } from './oauthRequestSize.js';
import { replacePriorConnections } from './replacePriorConnections.js';

export { GrantCoordinator, AssertionReplay, ConnectionIndex };

type BrokerEnv = Cloudflare.Env & { OAUTH_PROVIDER: OAuthHelpers; BROKER_COORDINATED?: string; COORDINATED_LOCAL_TEST?: string; COORDINATED_INDEX_LOCAL_TEST?: string; LOCAL_ASSERTION_REPLAY_TEST?: string; LOCAL_CIMD_TEST?: string; ASSERTION_REPLAY?: DurableObjectNamespace<AssertionReplay>; SESSION_ENCRYPTION_KEY?: string; GRANT_COORDINATORS?: DurableObjectNamespace<GrantCoordinator>; CONNECTION_INDEX?: DurableObjectNamespace<ConnectionIndex> };
/** Grants are held by per-grant coordinators: in production (BROKER_COORDINATED),
 *  or in the local experiment it grew out of. */
const coordinated = (env: BrokerEnv) => env.BROKER_COORDINATED === 'true' || env.COORDINATED_LOCAL_TEST === 'true';
/** Connections are listed from the per-user index rather than from KV. Always so in
 *  production: a listing must not depend on eventually consistent reads. */
const indexed = (env: BrokerEnv) => env.BROKER_COORDINATED === 'true' || env.COORDINATED_INDEX_LOCAL_TEST === 'true';
const callbackUri = (env: BrokerEnv) => `${env.BROKER_ORIGIN}/oauth/callback`;
const config = (env: BrokerEnv) => ({ supabaseUrl: env.SUPABASE_URL, publicKey: env.SUPABASE_ANON_KEY, clientId: env.SUPABASE_OAUTH_CLIENT_ID, redirectUri: callbackUri(env) });
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const coordinatedRevoke = (env: BrokerEnv, grant: string, owner: string) => revokeCoordinated(grant, owner,
  (id, user) => env.GRANT_COORDINATORS!.getByName(id).revoke(user),
  indexed(env) ? (id, user) => env.CONNECTION_INDEX!.getByName(user).revoke(user, id) : undefined);
function isSession(value: unknown): value is UpstreamSession {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return typeof v.userId === 'string' && !!v.userId && typeof v.accessToken === 'string' && !!v.accessToken && typeof v.refreshToken === 'string' && !!v.refreshToken && typeof v.expiresAt === 'number';
}
function unavailable(): Response { return new Response('Authorization unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
const authHandler = {
  async fetch(req: Request, env: BrokerEnv): Promise<Response> {
    const path = new URL(req.url).pathname;
    const oauth = env.OAUTH_PROVIDER;
    try {
      if (path === '/connections' || path.startsWith('/connections/')) {
        const cors = connectionsCors(req, (env as BrokerEnv & { APP_WEB_ORIGIN?: string }).APP_WEB_ORIGIN);
        if (req.method === 'OPTIONS') return new Response(null, { status: cors ? 204 : 403, headers: cors ?? undefined });
        const response = await handleConnections(req, env, oauth,
          coordinated(env) ? (grant, owner) => coordinatedRevoke(env, grant, owner) : undefined,
          coordinated(env) ? (grant, owner) => env.GRANT_COORDINATORS!.getByName(grant).listingState(owner) : undefined,
          indexed(env) ? async (owner, cursor) => {
            const result = await env.CONNECTION_INDEX!.getByName(owner).list(owner, cursor || '', 50);
            return result && { items: result.items, cursor: result.nextCursor };
          } : undefined,
          indexed(env) ? (grant, owner) => env.CONNECTION_INDEX!.getByName(owner).revoke(owner, grant) : undefined);
        if (!cors) return response;
        cors.forEach((value, key) => response.headers.set(key, value));
        return response;
      }
      if (path === '/authorize' && req.method === 'GET') {
        const request = await oauth.parseAuthRequest(req);
        const details = await oauth.describeConsent(request);
        const consent = await oauth.beginConsent(request);
        consent.headers.set('Content-Type', 'text/html; charset=utf-8');
        return new Response(consentPage(details, consent.handle), { headers: consent.headers });
      }
      if (path === '/authorize' && req.method === 'POST') {
        const form = await req.formData();
        const handle = String(form.get('handle') || '');
        if (form.get('decision') !== 'approve') {
          const denied = await oauth.denyConsent(req, handle);
          return new Response(null, { status: 302, headers: denied.headers });
        }
        const approved = await oauth.approveConsent(req, handle);
        const verifier = b64(crypto.getRandomValues(new Uint8Array(48)));
        const challenge = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
        const upstream = await oauth.beginUpstream(approved.request, { data: { verifier }, headers: approved.headers });
        // Not openid: that asks Supabase for an ID token, which it cannot sign while the
        // project uses an HS256 secret. The user is checked through /auth/v1/user instead.
        const target = new URL('/auth/v1/oauth/authorize', env.SUPABASE_URL);
        target.search = new URLSearchParams({ client_id: env.SUPABASE_OAUTH_CLIENT_ID, redirect_uri: callbackUri(env), response_type: 'code', scope: 'email', code_challenge: challenge, code_challenge_method: 'S256', state: upstream.state }).toString();
        upstream.headers.set('Location', target.toString());
        return new Response(null, { status: 302, headers: upstream.headers });
      }
      if (path === '/oauth/callback' && req.method === 'GET') {
        const upstream = await oauth.finishUpstream<{ verifier: string }>(req);
        const url = new URL(req.url);
        if (url.searchParams.has('error')) {
          upstream.headers.set('Location', authorizationErrorRedirect(upstream.request, 'access_denied'));
          return new Response(null, { status: 302, headers: upstream.headers });
        }
        const code = url.searchParams.get('code');
        if (!code || !upstream.data?.verifier) return unavailable();
        const session = await exchangeUpstream(config(env), { code, verifier: upstream.data.verifier });
        const completed = await oauth.completeAuthorization({ request: upstream.request, userId: session.userId, metadata: {}, scope: upstream.request.scope, props: coordinated(env) ? { userId: session.userId } : session, ...(coordinated(env) ? { revokeExistingGrants: false } : {}) });
        if (coordinated(env)) {
          // This code comes directly from the provider, never from a client.
          const codeParts = new URL(completed.redirectTo).searchParams.get('code')?.split(':');
          const grant = codeParts?.length === 3 && codeParts[0] === session.userId && /^[A-Za-z0-9_-]{1,128}$/.test(codeParts[1]) && codeParts[2] ? codeParts[1] : null;
          if (!grant || !upstream.request.clientId || !await initializeCoordinatedGrant(env.GRANT_COORDINATORS!.getByName(grant), env.SESSION_ENCRYPTION_KEY || '', session.userId, grant, session, upstream.request.clientId, true, indexed(env))) {
            if (grant) await Promise.allSettled([
              Promise.resolve().then(() => env.GRANT_COORDINATORS!.getByName(grant).revoke(session.userId)),
              Promise.resolve().then(() => oauth.revokeGrant(grant, session.userId)),
            ]);
            return unavailable();
          }
          if (indexed(env)) {
            let registered = false;
            try { registered = await env.CONNECTION_INDEX!.getByName(session.userId).register(session.userId, grant, upstream.request.clientId, Math.floor(Date.now() / 1000)); } catch { /* The outcome is unknown; do not release the code. */ }
            if (!registered) {
              // Each cleanup is attempted independently; none permits releasing
              // the code when registration has an unknown outcome.
              await Promise.allSettled([
                Promise.resolve().then(() => env.CONNECTION_INDEX!.getByName(session.userId).revoke(session.userId, grant)),
                Promise.resolve().then(() => env.GRANT_COORDINATORS!.getByName(grant).revoke(session.userId)),
                Promise.resolve().then(() => oauth.revokeGrant(grant, session.userId)),
              ]);
              return unavailable();
            }
          }
        }
        upstream.headers.set('Location', completed.redirectTo);
        return new Response(null, { status: 302, headers: upstream.headers });
      }
      const icon = siteIconResponse(req.method, path);
      if (icon) return icon;
      return new Response('Not found', { status: 404 });
    } catch (error) {
      if (error instanceof AuthorizationError && error.redirectTo) return Response.redirect(error.redirectTo, 302);
      if (error instanceof AuthorizationError || error instanceof CimdFetchError) return new Response('Authorization request is invalid or expired.', { status: 400, headers: { 'Cache-Control': 'no-store' } });
      console.error(JSON.stringify({ event: 'broker_authorization_failed', kind: error instanceof UpstreamAuthError ? error.kind : 'unexpected' }));
      return unavailable();
    }
  },
};
const apiHandler = {
  async fetch(req: Request, env: BrokerEnv, ctx: ExecutionContext): Promise<Response> {
    const session: unknown = coordinated(env)
      ? await authorizedSession((ctx as ExecutionContext & { auth?: { userId?: string } }).auth, ctx.props,
        (grant) => env.GRANT_COORDINATORS!.getByName(grant), env.SESSION_ENCRYPTION_KEY || '')
      : ctx.props;
    if (!isSession(session) || session.expiresAt <= Date.now()) return new Response('Unauthorized', { status: 401 });
    const client = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { global: { headers: { Authorization: `Bearer ${session.accessToken}` } }, auth: { autoRefreshToken: false, persistSession: false } });
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user || user.id !== session.userId) return new Response('Unauthorized', { status: 401 });
    return createMcpHandler(() => createMemqServer(client, user.id, memqViews, { pictureOrigin: env.SUPABASE_URL })).fetch(req);
  },
};

function providerOptions(origin: string, enableLocalCimd = false, candidateRefresh: RefreshRequest | null = null): OAuthProviderOptions<BrokerEnv> {
  return {
  apiRoute: '/mcp', apiHandler, defaultHandler: authHandler,
  authorizeEndpoint: '/authorize', tokenEndpoint: '/oauth/token', clientRegistrationEndpoint: '/oauth/register',
  resourceMetadata: { resource: `${origin}/mcp`, authorization_servers: [origin] },
  scopesSupported: ['offline_access'],
  clientIdMetadataDocumentEnabled: enableLocalCimd,
  accessTokenTTL: 300, refreshTokenTTL: 2592000,
  tokenExchangeCallback: async ({ grantType, props, env, userId, grantId, clientId }) => {
    if (coordinated(env)) {
      if (indexed(env) && grantType === 'refresh_token') {
        const verified = verifiedGrant({ userId }, props);
        let success = false;
        if (verified && verified.grant === grantId && clientId && candidateRefresh?.owner === userId && candidateRefresh.grant === grantId) {
          try {
            success = await coordinatedBoundRefresh(env.GRANT_COORDINATORS!.getByName(grantId), env.SESSION_ENCRYPTION_KEY || '', userId, grantId, clientId, candidateRefresh.digest,
              (previous) => exchangeUpstream(config(env), { refreshToken: previous.refreshToken, expectedUserId: userId }));
          } catch { /* Fail closed if the coordinator cannot be reached. */ }
        }
        if (!success) throw new OAuthError('temporarily_unavailable', { statusCode: 503, description: 'The connection is unavailable or needs to be reconnected.' });
        return { newProps: props };
      }
      const result = await coordinatedExchange({ grantType, props, userId, grantId, clientId },
        (grant) => env.GRANT_COORDINATORS!.getByName(grant), env.SESSION_ENCRYPTION_KEY || '',
        (previous) => exchangeUpstream(config(env), { refreshToken: previous.refreshToken, expectedUserId: userId }));
      if (!result) throw new OAuthError('temporarily_unavailable', { statusCode: 503, description: 'The connection is unavailable or needs to be reconnected.' });
      return result;
    }
    if (grantType !== 'refresh_token') return;
    if (!isSession(props)) throw new OAuthError('invalid_grant', { description: 'The connection is invalid.' });
    try {
      const session = await exchangeUpstream(config(env), { refreshToken: props.refreshToken, expectedUserId: props.userId });
      return { newProps: session };
    } catch (error) {
      if (error instanceof UpstreamAuthError && error.kind === 'invalid_grant') throw new OAuthError('invalid_grant', { description: 'The connection has expired.' });
      throw new OAuthError('temporarily_unavailable', { statusCode: 503, description: 'The connection is temporarily unavailable.' });
    }
  },
  };
}
function createProvider(origin: string, enableLocalCimd = false, candidateRefresh: RefreshRequest | null = null) {
  return new OAuthProvider<BrokerEnv>(providerOptions(origin, enableLocalCimd, candidateRefresh));
}
/** Once a new connection has its first tokens, earlier connections of the same app
 *  are replaced (src/replacePriorConnections.ts). Refreshes are not new connections. */
async function replaceAfterFirstIssue(env: BrokerEnv, origin: string, request: Request, response: Response): Promise<void> {
  const form = await request.formData();
  if (form.get('grant_type') !== 'authorization_code') return;
  const payload = await response.json() as { access_token?: unknown };
  const [owner, grant] = typeof payload.access_token === 'string' ? payload.access_token.split(':') : [];
  if (!owner || !grant) return;
  const oauth = getOAuthApi(providerOptions(origin), env);
  const index = env.CONNECTION_INDEX!.getByName(owner);
  await replacePriorConnections(grant, {
    list: (cursor) => index.list(owner, cursor, 50),
    client: (id) => oauth.lookupClient(id),
    revoke: async (id) => {
      if (!await coordinatedRevoke(env, id, owner)) return false;
      await oauth.revokeGrant(id, owner).catch(() => {});
      return true;
    },
  });
}
// The broker remains off until explicit, validated configuration is supplied.
export default {
  async fetch(req: Request, env: BrokerEnv, ctx: ExecutionContext): Promise<Response> {
    const production = env.BROKER_COORDINATED === 'true';
    // Production is one configuration, not a mixture: none of the local
    // experiments may be switched on beside it.
    if (production && (env.COORDINATED_LOCAL_TEST === 'true' || env.COORDINATED_INDEX_LOCAL_TEST === 'true' || env.LOCAL_ASSERTION_REPLAY_TEST === 'true' || env.LOCAL_CIMD_TEST === 'true')) return unavailable();
    const origin = validateBrokerRuntime(env as BrokerEnv & { BROKER_TEST_ONLY_ALLOW_EVENTUAL_CONSISTENCY?: string }, req.url, production);
    if (!origin || !env.OAUTH_KV) return unavailable();
    if (indexed(env) && (!coordinated(env) || !env.CONNECTION_INDEX)) return unavailable();
    if (env.LOCAL_CIMD_TEST === 'true' && !localCimdAllowed(coordinated(env), env.LOCAL_ASSERTION_REPLAY_TEST === 'true', Cloudflare.compatibilityFlags.global_fetch_strictly_public === true)) return unavailable();
    if (coordinated(env)) {
      try {
        if (await oauthRequestTooLarge(req as unknown as Request)) return Response.json({ error: 'invalid_request' }, { status: 413, headers: { 'Cache-Control': 'no-store' } });
      } catch { return unavailable(); }
      const allowed = production
        ? coordinatedProductionAllowed(origin, env.SUPABASE_URL, { coordinator: !!env.GRANT_COORDINATORS, index: !!env.CONNECTION_INDEX, key: validSessionEncryptionKey(env.SESSION_ENCRYPTION_KEY), strictPublicFetch: Cloudflare.compatibilityFlags.global_fetch_strictly_public === true })
        : localCoordinatorTestAllowed(origin, env.SUPABASE_URL, !!env.GRANT_COORDINATORS, validSessionEncryptionKey(env.SESSION_ENCRYPTION_KEY));
      if (!allowed) return unavailable();
      if (env.LOCAL_ASSERTION_REPLAY_TEST === 'true') {
        if (!env.ASSERTION_REPLAY) return unavailable();
        const namespace = env.ASSERTION_REPLAY;
        env = { ...env, OAUTH_KV: assertionReplayKv(env.OAUTH_KV, (key) => namespace.getByName(key).claim()) };
      }
      const candidateRefresh = indexed(env) ? await refreshRequest(req as unknown as Request) : null;
      const provider = createProvider(origin, env.LOCAL_CIMD_TEST === 'true', candidateRefresh);
      const response = await localRevocation(req, (request) => provider.fetch(request, env, ctx),
        (grant, owner) => coordinatedRevoke(env, grant, owner),
        (grant, owner, digest, client) => env.GRANT_COORDINATORS!.getByName(grant).hasIssuedToken(owner, client, digest));
      if (response) return response;
      const tokenRequestStartedAt = Date.now();
      // The provider consumes request bodies; preserve one copy for replay routing.
      const replayRequest = new URL(req.url).pathname === '/oauth/token' && req.method === 'POST' ? req.clone() as unknown as Request : null;
      const issueRequest = replayRequest && indexed(env) ? replayRequest.clone() : null;
      const providerEnv = replayRequest ? { ...env, OAUTH_KV: await replayCleanupBarrier(replayRequest, env.OAUTH_KV, (grant, owner) => coordinatedRevoke(env, grant, owner)) } : env;
      const providerResponse = await provider.fetch(req, providerEnv, ctx);
      const guardedResponse = replayRequest ? await coordinateCodeReplay(replayRequest, providerResponse, (grant, owner) => coordinatedRevoke(env, grant, owner)) : providerResponse;
      const recorded = await recordIssuedTokens(req, guardedResponse, (grant) => env.GRANT_COORDINATORS!.getByName(grant), tokenRequestStartedAt);
      // After the response is decided, never before: replacing earlier
      // connections must not hold up or undo the new one.
      if (issueRequest && recorded.ok) ctx.waitUntil(replaceAfterFirstIssue(env, origin, issueRequest as unknown as Request, recorded.clone() as unknown as Response).catch(() => {}));
      return recorded;
    }
    return createProvider(origin).fetch(req, env, ctx);
  },
};
