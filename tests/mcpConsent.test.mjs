import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

test('disabled website consent never initializes Supabase or reveals sign-in', () => {
  const config = readFileSync(new URL('../preview/memq-website/oauth/consent/config.js', import.meta.url), 'utf8');
  assert.match(config, /export const CONSENT_ENABLED\s*=\s*false\s*;/);
  const html = readFileSync(new URL('../preview/memq-website/oauth/consent/index.html', import.meta.url), 'utf8');
  assert.match(html, /<form id="login" hidden>/);
  assert.match(html, /<div id="consent" hidden>/);
  const source = readFileSync(new URL('../preview/memq-website/oauth/consent/consent.js', import.meta.url), 'utf8')
    .replace(/^import[^\n]*\n/, '');
  const status = { textContent: '', hidden: true };
  let initialized = false;
  const document = { getElementById(id) { assert.equal(id, 'status'); return status; } };
  vm.runInNewContext(source, { CONSENT_ENABLED: false, document, window: { supabase: { createClient() { initialized = true; } } } });
  assert.equal(initialized, false);
  assert.equal(status.hidden, false);
  assert.match(status.textContent, /not available yet/i);
});
