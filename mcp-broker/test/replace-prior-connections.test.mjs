import test from 'node:test';
import assert from 'node:assert/strict';
import { replacePriorConnections } from '../dist/replacePriorConnections.js';

const claude = (id) => ({ clientId: id, clientName: 'Claude', redirectUris: ['https://claude.ai/api/mcp/auth_callback'] });
const chatgpt = (id) => ({ clientId: id, clientName: 'ChatGPT', redirectUris: ['https://chatgpt.com/connector_platform_oauth_redirect'] });

function world(connections, clients, { failRevoke = [], pageSize = 50 } = {}) {
  const revoked = [];
  const deps = {
    async list(cursor) {
      const live = connections.filter((c) => !revoked.includes(c.id)).sort((a, b) => a.id.localeCompare(b.id));
      const start = cursor ? live.findIndex((c) => c.id === cursor) + 1 : 0;
      const items = live.slice(start, start + pageSize);
      return { items, nextCursor: start + pageSize < live.length ? items[items.length - 1].id : null };
    },
    async client(id) { return clients[id] ?? null; },
    async revoke(grant) { if (failRevoke.includes(grant)) return false; revoked.push(grant); return true; },
  };
  return { deps, revoked };
}

test('a connector added again replaces the earlier connections of that app only', async () => {
  const { deps, revoked } = world(
    [{ id: 'g1', clientId: 'c1', createdAt: 1 }, { id: 'g2', clientId: 'c2', createdAt: 2 }, { id: 'g3', clientId: 'c3', createdAt: 3 }, { id: 'g4', clientId: 'c4', createdAt: 4 }],
    { c1: claude('c1'), c2: chatgpt('c2'), c3: claude('c3'), c4: claude('c4') });
  assert.deepEqual(await replacePriorConnections('g4', deps), ['g1', 'g3']);
  assert.deepEqual(revoked, ['g1', 'g3']);
});

test('a sign-in that finishes late never replaces a newer connection', async () => {
  const { deps, revoked } = world(
    [{ id: 'old', clientId: 'c1', createdAt: 1 }, { id: 'newer', clientId: 'c2', createdAt: 5 }],
    { c1: claude('c1'), c2: claude('c2') });
  assert.deepEqual(await replacePriorConnections('old', deps), []);
  assert.deepEqual(revoked, []);
});

test('a connection that cannot be revoked is left for the person, and the rest still go', async () => {
  const { deps } = world(
    [{ id: 'g1', clientId: 'c1', createdAt: 1 }, { id: 'g2', clientId: 'c2', createdAt: 2 }, { id: 'g3', clientId: 'c3', createdAt: 3 }],
    { c1: claude('c1'), c2: claude('c2'), c3: claude('c3') }, { failRevoke: ['g1'] });
  assert.deepEqual(await replacePriorConnections('g3', deps), ['g2']);
});

test('finds the new connection and its peers across pages', async () => {
  const connections = Array.from({ length: 7 }, (_, i) => ({ id: `g${i}`, clientId: `c${i}`, createdAt: i }));
  const clients = Object.fromEntries(connections.map((c) => [c.clientId, claude(c.clientId)]));
  const { deps } = world(connections, clients, { pageSize: 2 });
  assert.deepEqual(await replacePriorConnections('g6', deps), ['g0', 'g1', 'g2', 'g3', 'g4', 'g5']);
});

test('does nothing when the index or the client cannot be read', async () => {
  assert.deepEqual(await replacePriorConnections('g1', { list: async () => null, client: async () => null, revoke: async () => true }), []);
  const { deps } = world([{ id: 'g1', clientId: 'c1', createdAt: 1 }, { id: 'g2', clientId: 'c2', createdAt: 2 }], { c1: claude('c1') });
  assert.deepEqual(await replacePriorConnections('g2', deps), []);
  assert.deepEqual(await replacePriorConnections('missing', deps), []);
});
