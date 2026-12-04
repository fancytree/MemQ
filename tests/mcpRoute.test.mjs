import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function routeFor(enabled) {
  const source = readFileSync(new URL('../app/profile/connections.tsx', import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }).outputText;
  const Redirect = Symbol('Redirect');
  let unexpected = 0;
  const jsx = (type, props) => ({ type, props });
  const colors = new Proxy({}, { get: () => '#000' });
  // The screen is laid out from the design system's scales, read while its
  // styles are built: any step of a scale is a number, any type style an object.
  const steps = new Proxy({}, { get: () => 0 });
  const styles = new Proxy({}, { get: () => ({}) });
  const modules = {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'expo-router': { Redirect, useFocusEffect: () => { unexpected++; } },
    '@/lib/mcp': { mcpEnabled: enabled, mcpBrokerUrl: 'https://example.test' },
    '@/theme': { colors, fonts: colors, layout: colors, space: steps, radius: steps, type: styles },
    '@/theme/typography': { oneLine: (value) => value },
    'react-native': { StyleSheet: { create: (value) => value } },
  };
  const exports = {};
  const generic = new Proxy({}, { get: () => () => { unexpected++; } });
  vm.runInNewContext(js, { exports, require: (name) => modules[name] || generic, __DEV__: false, URL });
  return { rendered: exports.default(), Redirect, getUnexpected: () => unexpected };
}

test('disabled MCP deep link redirects before the connections screen mounts', () => {
  const { rendered, Redirect, getUnexpected } = routeFor(false);
  assert.equal(rendered.type, Redirect);
  assert.equal(rendered.props.href, '/profile/settings');
  assert.equal(getUnexpected(), 0);
});

test('enabled MCP route renders the connections screen', () => {
  const { rendered, Redirect, getUnexpected } = routeFor(true);
  assert.notEqual(rendered.type, Redirect);
  assert.equal(typeof rendered.type, 'function');
  assert.equal(getUnexpected(), 0);
});
