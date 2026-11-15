import test from 'node:test';
import assert from 'node:assert/strict';
import { replayCleanupBarrier } from '../dist/replayCleanupBarrier.js';

const request = (code = 'alice:grant:secret') => new Request('http://localhost/oauth/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code }) });

test('does not deny before the verified provider reaches the matching cleanup list', async () => {
  const calls = [];
  const kv = { list: async (options) => { calls.push(['list', options.prefix]); return { keys: [], list_complete: true }; } };
  const guarded = await replayCleanupBarrier(request(), kv, async (...args) => { calls.push(['deny', ...args]); return true; });
  assert.deepEqual(calls, []);
  await guarded.list({ prefix: 'token:other:grant:' });
  assert.deepEqual(calls, [['list', 'token:other:grant:']]);
  await guarded.list({ prefix: 'token:alice:grant:' });
  await guarded.list({ prefix: 'token:alice:grant:', cursor: 'next' });
  assert.deepEqual(calls, [['list', 'token:other:grant:'], ['deny', 'grant', 'alice'], ['list', 'token:alice:grant:'], ['list', 'token:alice:grant:']]);
});

test('does not let cleanup reach KV when denial fails', async () => {
  let listed = false;
  const kv = { list: async () => { listed = true; return { keys: [], list_complete: true }; } };
  const guarded = await replayCleanupBarrier(request(), kv, async () => false);
  await assert.rejects(guarded.list({ prefix: 'token:alice:grant:' }), /denial unavailable/);
  assert.equal(listed, false);
});

test('waits for durable denial before allowing provider cleanup', async () => {
  let release;
  let listed = false;
  const waiting = new Promise((resolve) => { release = resolve; });
  const kv = { list: async () => { listed = true; return { keys: [], list_complete: true }; } };
  const guarded = await replayCleanupBarrier(request(), kv, async () => { await waiting; return true; });
  const cleanup = guarded.list({ prefix: 'token:alice:grant:' });
  await Promise.resolve();
  assert.equal(listed, false);
  release();
  await cleanup;
  assert.equal(listed, true);
});
