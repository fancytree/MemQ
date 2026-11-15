import { env } from 'cloudflare:workers';
import { runInDurableObject } from 'cloudflare:test';
import { expect, it, vi } from 'vitest';
import broker from '../../src/index.js';

const encode = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const json = (value) => encode(new TextEncoder().encode(JSON.stringify(value)));

it.each([
  [false, false, false],
  [true, false, false],
  [true, true, false],
  [false, false, true],
])('does not release a code after a lost callback response (coordinator cleanup: %s, index cleanup: %s, initialization: %s)', async (failCoordinatorCleanup, failIndexCleanup, failInitialization) => {
  const origin = 'http://127.0.0.1:18791';
  const owner = `owner-${crypto.randomUUID()}`;
  const index = env.CONNECTION_INDEX.getByName(owner);
  let grantId;
  const bindings = {
    OAUTH_KV: env.OAUTH_KV, BROKER_ENABLED: 'true', BROKER_ORIGIN: origin,
    SUPABASE_URL: 'http://127.0.0.1:55421', SUPABASE_OAUTH_CLIENT_ID: 'synthetic-client', SUPABASE_ANON_KEY: 'synthetic-key',
    SESSION_ENCRYPTION_KEY: encode(new Uint8Array(32)), GRANT_COORDINATORS: { getByName: (id) => {
      const stub = env.GRANTS.getByName(id);
      return { initialize: async (...args) => { if (!failInitialization) return stub.initialize(...args); grantId = id; expect(await stub.initialize(...args)).toBe(true); throw new Error('simulated lost initialization response'); }, revoke: (...args) => failCoordinatorCleanup ? Promise.reject(new Error('simulated coordinator failure')) : stub.revoke(...args) };
    } },
    COORDINATED_LOCAL_TEST: 'true', COORDINATED_INDEX_LOCAL_TEST: 'true',
    CONNECTION_INDEX: { getByName: () => ({ register: async (...args) => { grantId = args[1]; expect(await index.register(...args)).toBe(true); throw new Error('simulated lost response'); }, revoke: (...args) => failIndexCleanup ? Promise.reject(new Error('simulated index failure')) : index.revoke(...args) }) },
  };
  const ctx = { waitUntil() {} };
  vi.stubGlobal('fetch', async (input) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (url.pathname === '/auth/v1/oauth/token') return Response.json({ access_token: 'sample-access', refresh_token: 'sample-refresh', expires_in: 3600 });
    if (url.pathname === '/auth/v1/user') return Response.json({ id: owner });
    throw new Error('Unexpected upstream request');
  });
  try {
    const registered = await broker.fetch(new Request(`${origin}/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Synthetic', redirect_uris: ['https://client.example/callback'], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }) }), bindings, ctx);
    expect(registered.status).toBe(201);
    const client = await registered.json();
    const verifier = 'b'.repeat(64);
    const challenge = encode(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    const params = new URLSearchParams({ client_id: client.client_id, redirect_uri: 'https://client.example/callback', response_type: 'code', scope: 'offline_access', resource: `${origin}/mcp`, code_challenge: challenge, code_challenge_method: 'S256', state: 'example' });
    const consent = await broker.fetch(new Request(`${origin}/authorize?${params}`), bindings, ctx);
    const handle = (await consent.text()).match(/name="handle" value="([^"]+)"/)?.[1];
    const cookie = consent.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ');
    const approved = await broker.fetch(new Request(`${origin}/authorize`, { method: 'POST', headers: { cookie }, body: new URLSearchParams({ handle, decision: 'approve' }) }), bindings, ctx);
    const callback = new URL(`${origin}/oauth/callback`);
    callback.searchParams.set('state', new URL(approved.headers.get('location')).searchParams.get('state'));
    callback.searchParams.set('code', 'synthetic-code');
    const callbackCookie = approved.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ');
    const response = await broker.fetch(new Request(callback, { headers: { cookie: callbackCookie } }), bindings, ctx);
    expect(response.status).toBe(503);
    expect(response.headers.get('location')).toBeNull();
    const recorded = await index.list(owner);
    expect(recorded.items).toHaveLength(failIndexCleanup ? 1 : 0);
    expect(await env.GRANTS.getByName(grantId).listingState(owner)).toBe(failCoordinatorCleanup ? 'pending' : 'revoked');
    const direct = `${json({ alg: 'none' })}.${json({ sub: owner })}.synthetic`;
    const list = await broker.fetch(new Request(`${origin}/connections`, { headers: { authorization: `Bearer ${direct}` } }), { ...bindings, CONNECTION_INDEX: env.CONNECTION_INDEX, GRANT_COORDINATORS: env.GRANTS }, ctx);
    expect(list.status).toBe(200);
    const connections = (await list.json()).connections;
    expect(connections.map((grant) => grant.status)).toEqual(failIndexCleanup ? ['pending'] : []);
    if (failIndexCleanup) {
      const grant = env.GRANTS.getByName(grantId);
      await runInDurableObject(grant, (_instance, state) => {
        const row = state.storage.sql.exec('SELECT value FROM grant_state WHERE id = 1').one();
        const record = JSON.parse(row.value);
        record.pendingExpiresAt = Date.now() - 1;
        state.storage.sql.exec('UPDATE grant_state SET value = ? WHERE id = 1', JSON.stringify(record));
      });
      const expired = await broker.fetch(new Request(`${origin}/connections`, { headers: { authorization: `Bearer ${direct}` } }), { ...bindings, CONNECTION_INDEX: env.CONNECTION_INDEX, GRANT_COORDINATORS: env.GRANTS }, ctx);
      expect(expired.status).toBe(200);
      expect((await expired.json()).connections).toEqual([]);
      expect(await grant.listingState(owner)).toBe('revoked');
    }
  } finally { vi.unstubAllGlobals(); }
});
