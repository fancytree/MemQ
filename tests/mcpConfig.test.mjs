import test from 'node:test';
import assert from 'node:assert/strict';
import { mcpEndpoint, mcpFeatureAvailable } from '../lib/mcpConfig.ts';

test('MCP entry points need an enabled flag and both valid endpoints', () => {
  const broker = mcpEndpoint('https://broker.example/', false);
  const server = mcpEndpoint('https://broker.example/mcp', false);
  assert.equal(mcpFeatureAvailable('true', broker, server), true);
  assert.equal(mcpFeatureAvailable('false', broker, server), false);
  assert.equal(mcpFeatureAvailable('true', broker, undefined), false);
  assert.equal(mcpFeatureAvailable('true', undefined, server), false);
});

test('MCP endpoint validation permits local HTTP only in development', () => {
  assert.equal(mcpEndpoint('http://127.0.0.1:8787/mcp', true), 'http://127.0.0.1:8787/mcp');
  for (const url of ['http://127.0.0.1:8787/mcp', 'http://example.com', 'https://user:secret@example.com', 'https://example.com/mcp?token=x', 'https://example.com/#fragment', 'not a URL']) {
    assert.equal(mcpEndpoint(url, false), undefined);
  }
  assert.equal(mcpEndpoint('http://example.com', true), undefined);
});
