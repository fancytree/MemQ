import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import broker from '../../src/index.js';

const encode = (value) => btoa(String.fromCharCode(...value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const origin = 'https://mcp.example.com';
const metadata = `${origin}/.well-known/oauth-authorization-server`;
const ctx = { waitUntil() {} };
// The fixture is built with global_fetch_strictly_public, as production must be.
const production = {
  OAUTH_KV: env.OAUTH_KV, BROKER_ENABLED: 'true', BROKER_ORIGIN: origin, SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_OAUTH_CLIENT_ID: 'synthetic-client', SUPABASE_ANON_KEY: 'synthetic-key', SESSION_ENCRYPTION_KEY: encode(new Uint8Array(32)),
  GRANT_COORDINATORS: env.GRANTS, CONNECTION_INDEX: env.CONNECTION_INDEX, BROKER_COORDINATED: 'true',
};
const status = async (bindings, url = metadata) => (await broker.fetch(new Request(url), bindings, ctx)).status;

describe('production broker configuration', () => {
  it('serves a public HTTPS origin when every safeguard is present', async () => {
    expect(await status(production)).toBe(200);
  });

  it('does not start without a coordinator, the index or a valid session key', async () => {
    expect(await status({ ...production, GRANT_COORDINATORS: undefined })).toBe(503);
    expect(await status({ ...production, CONNECTION_INDEX: undefined })).toBe(503);
    expect(await status({ ...production, SESSION_ENCRYPTION_KEY: undefined })).toBe(503);
    expect(await status({ ...production, SESSION_ENCRYPTION_KEY: 'not-a-key' })).toBe(503);
  });

  it('refuses to run beside any local experiment', async () => {
    for (const flag of ['COORDINATED_LOCAL_TEST', 'COORDINATED_INDEX_LOCAL_TEST', 'LOCAL_ASSERTION_REPLAY_TEST', 'LOCAL_CIMD_TEST']) {
      expect(await status({ ...production, [flag]: 'true' }), flag).toBe(503);
    }
  });

  it('keeps the uncoordinated path off public origins', async () => {
    expect(await status({ ...production, BROKER_COORDINATED: undefined })).toBe(503);
  });

  it('answers only on its own origin and over HTTPS to a hosted upstream', async () => {
    expect(await status(production, 'https://evil.example/.well-known/oauth-authorization-server')).toBe(503);
    expect(await status({ ...production, SUPABASE_URL: 'http://127.0.0.1:55421' })).toBe(503);
  });

});
