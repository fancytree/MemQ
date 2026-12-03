import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { createMemqServer } from '../dist/tools.js';
import { proAccount } from './fixtures/pro-account.mjs';

test('ambiguous creation failures tell the client to check before retrying', async () => {
  const id = 'fcb0cc9d-94a1-4d66-a748-830fc44fbaee';
  const card = { term: 'Cell', definition: 'Basic unit of life' };
  const questions = [
    { question_type: 'mcq', question_text: 'What is a cell?', options: ['Unit of life', 'A planet', 'A color', 'A sound', 'A country'], correct_answer: 'Unit of life' },
    { question_type: 'fill_blank', question_text: 'Define a cell.', correct_answer: 'Unit of life' },
  ];
  let throwNetwork = false;
  const failure = async () => {
    if (throwNetwork) throw new Error('secret-provider-detail');
    return { data: null, error: { message: 'connection lost' } };
  };
  const client = {
    rpc: failure,
    from() {
      const query = {
        select() { return query; }, eq() { return query; },
        async maybeSingle() { return { data: { id, name: 'Biology', learning_mode: 'knowledge' }, error: null }; },
        insert() { return { select: failure }; },
      };
      return query;
    },
  };
  const handler = createMcpHandler(() => createMemqServer(proAccount(client), 'synthetic-owner'));
  const cases = [
    ['create_lesson', { name: 'Biology', cards: [card] }],
    ['create_lesson_with_practice', { name: 'Biology', cards: [{ ...card, questions }] }],
    ['add_cards_with_practice', { lesson_id: id, cards: [{ ...card, questions }] }],
    ['add_cards', { lesson_id: id, cards: [card] }],
    ['add_practice_questions', { lesson_id: id, questions: [{ ...questions[0], card_id: id, card_revision: id }] }],
  ];
  for (const [name, args] of cases) for (const throws of [false, true]) {
    throwNetwork = throws;
    const response = await handler.fetch(new Request('https://example.test/mcp', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    }));
    const body = await response.text();
    assert.match(body, /result is unknown/i, name);
    assert.match(body, /before retrying/i, name);
    assert.doesNotMatch(body, /nothing was saved|no .* were saved/i, name);
    assert.doesNotMatch(body, /secret-provider-detail/, name);
  }
});

test('unexpected database exceptions are not exposed to MCP clients', async () => {
  const id = 'fcb0cc9d-94a1-4d66-a748-830fc44fbaee';
  const secret = 'synthetic-provider-secret-and-internal-address';
  const query = {
    select() { return query; }, eq() { return query; }, order() { return query; }, update() { return query; }, delete() { return query; },
    async range() { throw new Error(secret); },
    async maybeSingle() { throw new Error(secret); },
  };
  const client = { from() { return query; }, async rpc() { throw new Error(secret); } };
  const handler = createMcpHandler(() => createMemqServer(proAccount(client), 'owner'));
  for (const [name, args] of [
    ['list_lessons', {}],
    ['list_cards', { lesson_id: id }],
    ['update_lesson', { lesson_id: id, name: 'Example' }],
    ['update_card', { lesson_id: id, card_id: id, term: 'Example' }],
    ['delete_cards', { card_ids: [id], confirm: true }],
  ]) {
    const response = await handler.fetch(new Request('https://example.test/mcp', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    }));
    const body = await response.text();
    assert.doesNotMatch(body, /synthetic-provider-secret-and-internal-address/, name);
    assert.match(body, /inspect it before retrying/, name);
  }
});

test('edit and delete response errors advise inspecting data before retrying', async () => {
  const id = 'fcb0cc9d-94a1-4d66-a748-830fc44fbaee';
  const client = {
    async rpc() { return { data: null, error: { message: 'synthetic internal detail' } }; },
    from(table) {
      let write = false;
      const query = {
        select() { return query; }, eq() { return query; },
        update() { write = true; return query; }, delete() { write = true; return query; }, in() { return query; },
        // Awaited as a list: the cards read before deleting, then the deletion.
        then(resolve) {
          if (write) return resolve({ data: null, error: { message: 'synthetic internal detail' } });
          return resolve({ data: [{ id, term: 'Example', definition: 'Example', lessons: { id, user_id: 'owner', name: 'Example', learning_mode: 'knowledge', cover_style: null } }], error: null });
        },
        async maybeSingle() {
          if (write) return { data: null, error: { message: 'synthetic internal detail' } };
          return { data: table === 'terms' ? { id, content_revision: id } : { id, learning_mode: 'knowledge' }, error: null };
        },
      };
      return query;
    },
  };
  const handler = createMcpHandler(() => createMemqServer(proAccount(client), 'owner'));
  const question = { card_id: id, card_revision: id, question_type: 'fill_blank', question_text: 'Explain', correct_answer: 'Example' };
  for (const [name, args] of [
    ['update_lesson', { lesson_id: id, name: 'Example' }],
    ['delete_lessons', { lesson_ids: [id], confirm: true }],
    ['update_card', { lesson_id: id, card_id: id, term: 'Example' }],
    ['delete_cards', { card_ids: [id], confirm: true }],
    ['replace_practice_question', { lesson_id: id, question_id: id, question }],
    ['delete_practice_question', { lesson_id: id, card_id: id, question_id: id, confirm: true }],
  ]) {
    const response = await handler.fetch(new Request('https://example.test/mcp', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    }));
    const body = await response.text();
    assert.match(body, /result is unknown/i, name);
    assert.match(body, /before retrying/i, name);
    assert.doesNotMatch(body, /synthetic internal detail/, name);
  }
});
