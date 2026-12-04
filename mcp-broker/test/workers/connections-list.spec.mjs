import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleConnections } from '../../src/connections.js';

const encode = (value) => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const directToken = `${encode({ alg: 'none' })}.${encode({ sub: 'alice', role: 'authenticated' })}.synthetic`;
const request = () => new Request('http://localhost/connections', { headers: { authorization: `Bearer ${directToken}` } });
const config = { SUPABASE_URL: 'http://localhost:55421', SUPABASE_ANON_KEY: 'synthetic' };

describe('coordinated connection listing', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('filters a stale provider grant using authenticated owner and Durable Objects', async () => {
    const ids = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
    const stubs = ids.map((id) => env.GRANTS.getByName(id));
    expect(await stubs[0].initialize('alice', 'synthetic', 'client')).toBe(true);
    expect(await stubs[1].initialize('alice', 'synthetic', 'client')).toBe(true);
    expect(await stubs[1].revoke('alice')).toBe(true);
    expect(await stubs[2].initialize('alice', 'synthetic', 'client', true)).toBe(true);
    const oauth = {
      listUserGrants: vi.fn(async () => ({ items: ids.map((id) => ({ id, clientId: 'client', createdAt: 1 })), cursor: 'next' })),
      lookupClient: vi.fn(async () => ({ clientName: 'Example app' })),
    };
    vi.stubGlobal('fetch', async () => Response.json({ id: 'alice' }));
    const response = await handleConnections(request(), config, oauth, undefined, (id, owner) => env.GRANTS.getByName(id).listingState(owner));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.connections.map((entry) => entry.id)).toEqual([ids[0], ids[2]]);
    expect(body.connections.map((entry) => entry.status)).toEqual(['active', 'pending']);
    expect(body.nextCursor).toBe('next');
    expect(oauth.listUserGrants).toHaveBeenCalledWith('alice', expect.anything());
    expect(oauth.lookupClient).toHaveBeenCalledTimes(2);
  });

  it('does not return a partial list when a coordinator is missing', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ id: 'alice' }));
    const oauth = { listUserGrants: async () => ({ items: [{ id: crypto.randomUUID(), clientId: 'client' }] }), lookupClient: vi.fn() };
    await expect(handleConnections(request(), config, oauth, undefined, (id, owner) => env.GRANTS.getByName(id).listingState(owner))).rejects.toThrow('Connection state unavailable');
    expect(oauth.lookupClient).not.toHaveBeenCalled();
  });

  it('marks a verified revoked entry so later index pages skip it', async () => {
    const owner = `owner-${crypto.randomUUID()}`;
    const index = env.CONNECTION_INDEX.getByName(owner);
    const ids = [crypto.randomUUID(), crypto.randomUUID()];
    for (const id of ids) {
      expect(await index.register(owner, id, 'client', 1)).toBe(true);
      expect(await env.GRANTS.getByName(id).initialize(owner, 'synthetic', 'client')).toBe(true);
    }
    expect(await env.GRANTS.getByName(ids[0]).revoke(owner)).toBe(true);
    vi.stubGlobal('fetch', async () => Response.json({ id: owner }));
    const token = `${encode({ alg: 'none' })}.${encode({ sub: owner })}.synthetic`;
    const req = new Request('http://localhost/connections', { headers: { authorization: `Bearer ${token}` } });
    const oauth = { lookupClient: async () => ({ clientName: 'Example app' }) };
    const response = await handleConnections(req, config, oauth, undefined,
      (id, user) => env.GRANTS.getByName(id).listingState(user),
      async (user, cursor) => { const page = await index.list(user, cursor || '', 50); return { items: page.items, cursor: page.nextCursor }; },
      (id, user) => index.revoke(user, id));
    expect(response.status).toBe(200);
    expect((await response.json()).connections.map((entry) => entry.id)).toEqual([ids[1]]);
    expect((await index.list(owner)).items.map((entry) => entry.id)).toEqual([ids[1]]);
  });
});
