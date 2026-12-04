import test from 'node:test';
import assert from 'node:assert/strict';
import { filterVisibleGrants } from '../dist/connections.js';

test('connection listing removes revoked KV records and preserves pending grants', async () => {
  const grants = [{ id: 'active' }, { id: 'revoked' }, { id: 'pending' }];
  const seen = [];
  const result = await filterVisibleGrants(grants, 'owner', async (grant, owner) => {
    seen.push([grant, owner]);
    return grant === 'revoked' ? 'revoked' : grant === 'pending' ? 'pending' : 'active';
  });
  assert.deepEqual(result.map((grant) => grant.id), ['active', 'pending']);
  assert.deepEqual(result.map((grant) => grant.status), ['active', 'pending']);
  assert.deepEqual(seen.map(([, owner]) => owner), ['owner', 'owner', 'owner']);
});

test('connection listing fails closed when any grant state is missing or unavailable', async () => {
  const grants = [{ id: 'one' }, { id: 'two' }];
  await assert.rejects(filterVisibleGrants(grants, 'owner', async (grant) => grant === 'one' ? 'active' : 'unknown'));
  await assert.rejects(filterVisibleGrants(grants, 'owner', async () => { throw new Error('offline'); }));
  await assert.rejects(filterVisibleGrants(grants, 'owner', async () => 'unexpected'));
});

test('connection listing reports a refresh in progress instead of active', async () => {
  const result = await filterVisibleGrants([{ id: 'one' }], 'owner', async () => 'refreshing');
  assert.equal(result[0].status, 'refreshing');
});

test('only confirmed revoked grants are marked in the index; cleanup failure is surfaced', async () => {
  const grants = [{ id: 'active' }, { id: 'revoked' }];
  const cleaned = [];
  const state = async (id) => id === 'active' ? 'active' : 'revoked';
  await filterVisibleGrants(grants, 'owner', state, async (id, owner) => { cleaned.push([id, owner]); return true; });
  assert.deepEqual(cleaned, [['revoked', 'owner']]);
  await assert.rejects(filterVisibleGrants(grants, 'owner', state, async () => false), /cleanup unavailable/);
});
