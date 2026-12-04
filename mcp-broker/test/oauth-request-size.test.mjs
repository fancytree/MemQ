import test from 'node:test';
import assert from 'node:assert/strict';
import { oauthRequestTooLarge } from '../dist/oauthRequestSize.js';
const req = (body, headers = {}) => new Request('https://example.test/oauth/token', { method: 'POST', headers, body, duplex: 'half' });

test('bounds actual token request bytes without consuming valid requests', async () => {
  const normal = req('grant_type=refresh_token&refresh_token=example');
  assert.equal(await oauthRequestTooLarge(normal), false);
  assert.equal(await normal.text(), 'grant_type=refresh_token&refresh_token=example');
  assert.equal(await oauthRequestTooLarge(req('x'.repeat(65536))), false);
  assert.equal(await oauthRequestTooLarge(req('x'.repeat(65537))), true);
  assert.equal(await oauthRequestTooLarge(req('x', { 'content-length': '65537' })), true);
});

test('counts UTF-8 bytes and streamed input even without a length header', async () => {
  assert.equal(await oauthRequestTooLarge(req('中'.repeat(21846))), true);
  const stream = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(32768)); controller.enqueue(new Uint8Array(32769)); controller.close(); } });
  assert.equal(await oauthRequestTooLarge(req(stream)), true);
  assert.equal(await oauthRequestTooLarge(new Request('https://example.test/mcp', { method: 'POST', body: 'x'.repeat(65537) })), false);
});

test('bounds consent and client registration requests too', async () => {
  for (const path of ['/authorize', '/oauth/register']) {
    const request = new Request(`https://example.test${path}`, { method: 'POST', body: 'x'.repeat(65537) });
    assert.equal(await oauthRequestTooLarge(request), true);
  }
  assert.equal(await oauthRequestTooLarge(new Request('https://example.test/authorize')), false);
});
