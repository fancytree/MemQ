import test from 'node:test';
import assert from 'node:assert/strict';
import { coordinateCodeReplay } from '../dist/coordinatedCodeReplay.js';

const request = (code = 'alice:grant:secret') => new Request('http://localhost/oauth/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code }) });
const replay = () => Response.json({ error: 'invalid_grant', error_description: 'Authorization code already used' }, { status: 400 });

test('coordinates denial only after the pinned provider confirms a verified code replay', async () => {
  const calls = [];
  const denied = await coordinateCodeReplay(request(), replay(), async (...args) => { calls.push(args); return true; });
  assert.equal(denied.status, 400);
  assert.deepEqual(calls, [['grant', 'alice']]);
  const other = Response.json({ error: 'invalid_grant', error_description: 'Invalid authorization code' }, { status: 400 });
  await coordinateCodeReplay(request(), other, async () => { throw new Error('must not run'); });
  assert.equal(calls.length, 1);
});

test('fails closed if replay routing or coordinated denial is unavailable', async () => {
  assert.equal((await coordinateCodeReplay(request('malformed'), replay(), async () => true)).status, 503);
  assert.equal((await coordinateCodeReplay(request(), replay(), async () => false)).status, 503);
  assert.equal((await coordinateCodeReplay(request(), replay(), async () => { throw new Error('offline'); })).status, 503);
});
