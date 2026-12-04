import test from 'node:test';
import assert from 'node:assert/strict';
import { siteIconResponse } from '../dist/siteIcon.js';

test('the broker answers the places a website icon is looked for with MemQ\'s PNG', async () => {
  for (const path of ['/favicon.ico', '/favicon.png', '/apple-touch-icon.png']) {
    const response = siteIconResponse('GET', path);
    assert.ok(response, path);
    assert.equal(response.headers.get('Content-Type'), 'image/png');
    const bytes = new Uint8Array(await response.arrayBuffer());
    assert.deepEqual([...bytes.slice(1, 4)].map((b) => String.fromCharCode(b)).join(''), 'PNG', `${path} is not a PNG`);
    assert.ok(bytes.length < 10_000 && bytes.length > 500, `${path} is ${bytes.length} bytes`);
  }
});

test('the front page names the icon, and nothing else is answered', async () => {
  const front = siteIconResponse('GET', '/');
  assert.match(await front.text(), /<link rel="icon" type="image\/png"[^>]*href="\/favicon.png"/);
  assert.equal(siteIconResponse('GET', '/mcp'), null);
  assert.equal(siteIconResponse('POST', '/favicon.ico'), null);
  assert.equal(siteIconResponse('GET', '/authorize'), null);
});
