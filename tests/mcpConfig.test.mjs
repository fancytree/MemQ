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

test('disabled MCP does not initialize configured endpoints at startup', async () => {
  const { readFileSync } = await import('node:fs');
  const vm = await import('node:vm');
  const ts = (await import('typescript')).default;
  const source = readFileSync(new URL('../lib/mcp.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const exports = {};
  let parsed = 0;
  vm.runInNewContext(js, {
    exports, __DEV__: false,
    process: { env: { EXPO_PUBLIC_MCP_ENABLED: 'false', EXPO_PUBLIC_MCP_BROKER_URL: 'https://example.test', EXPO_PUBLIC_MCP_SERVER_URL: 'https://example.test/mcp' } },
    require: (name) => {
      if (name === 'react-native-url-polyfill/auto') throw new Error('disabled MCP must not initialize the polyfill');
      return name === './mcpConfig' ? {
        mcpEndpoint() { parsed++; throw new Error('disabled endpoints must not be initialized'); },
        mcpFeatureAvailable: (flag, broker, server) => flag === 'true' && !!broker && !!server,
      } : {};
    },
  });
  assert.equal(parsed, 0);
  assert.equal(exports.mcpEnabled, false);
  assert.equal(exports.mcpBrokerUrl, undefined);
  assert.equal(exports.mcpServerUrl, undefined);
});

test('enabled MCP initializes the native URL polyfill before parsing endpoints', async () => {
  const { readFileSync } = await import('node:fs');
  const vm = await import('node:vm');
  const ts = (await import('typescript')).default;
  const source = readFileSync(new URL('../lib/mcp.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const exports = {};
  let ready = false;
  vm.runInNewContext(js, {
    exports, __DEV__: false,
    process: { env: { EXPO_PUBLIC_MCP_ENABLED: 'true', EXPO_PUBLIC_MCP_BROKER_URL: 'https://example.test', EXPO_PUBLIC_MCP_SERVER_URL: 'https://example.test/mcp' } },
    require: (name) => {
      if (name === 'react-native-url-polyfill/auto') { ready = true; return {}; }
      if (name === './mcpConfig') return {
        mcpEndpoint(value) { assert.equal(ready, true); return value; },
        mcpFeatureAvailable: (flag, broker, server) => flag === 'true' && !!broker && !!server,
      };
      return {};
    },
  });
  assert.equal(exports.mcpEnabled, true);
});
