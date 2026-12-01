import test from 'node:test';
import assert from 'node:assert/strict';
import { sameApp } from '../dist/sameApp.js';

const claude = (id) => ({ clientId: id, clientName: 'Claude', redirectUris: ['https://claude.ai/api/mcp/auth_callback'] });

test('a connector added again is the same app, whatever its new client ID', () => {
  assert.equal(sameApp(claude('a'), claude('b')), true);
  assert.equal(sameApp(claude('a'), { ...claude('b'), clientName: '  claude ' }), true);
  assert.equal(sameApp(claude('a'), { ...claude('b'), redirectUris: ['https://claude.ai/other/path'] }), true);
});

test('the same client is always the same app', () => {
  assert.equal(sameApp(claude('a'), { clientId: 'a', redirectUris: [] }), true);
});

test('a name proves nothing without the same sites', () => {
  assert.equal(sameApp(claude('a'), { ...claude('b'), redirectUris: ['https://evil.example/callback'] }), false);
  assert.equal(sameApp(claude('a'), { ...claude('b'), redirectUris: ['https://claude.ai/cb', 'https://evil.example/cb'] }), false);
  assert.equal(sameApp(claude('a'), { clientId: 'b', clientName: 'ChatGPT', redirectUris: ['https://claude.ai/api/mcp/auth_callback'] }), false);
});

test('unnamed, loopback and custom-scheme clients never replace each other', () => {
  assert.equal(sameApp({ ...claude('a'), clientName: '' }, { ...claude('b'), clientName: '' }), false);
  const local = (id) => ({ clientId: id, clientName: 'Editor', redirectUris: ['http://127.0.0.1:3000/cb'] });
  assert.equal(sameApp(local('a'), local('b')), false);
  const custom = (id) => ({ clientId: id, clientName: 'Editor', redirectUris: ['myapp://callback'] });
  assert.equal(sameApp(custom('a'), custom('b')), false);
});
