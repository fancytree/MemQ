import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { createMemqServer } from '../dist/tools.js';
import { displayLength, LIMITS, questionFor } from '../../lib/practiceRound.ts';
import { chooseSavedQuestion, isCurrentPracticeQuestion } from '../../lib/practiceQuestions.ts';
import { proAccount } from './fixtures/pro-account.mjs';

const id = 'fcb0cc9d-94a1-4d66-a748-830fc44fbaee';
const client = proAccount({ async rpc(_name, args) { return { data: args, error: null }; } });
const handler = createMcpHandler(() => createMemqServer(client, 'owner'));
async function call(name, args) {
  const response = await handler.fetch(new Request('https://example.test/mcp', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  }));
  const raw = await response.text();
  return JSON.parse(raw.startsWith('event:') ? raw.split('\n').find(line => line.startsWith('data: ')).slice(6) : raw);
}
const mcq = (choice) => ({ question_type: 'mcq', question_text: 'Choose', correct_answer: 'correct', options: ['correct', choice, 'third', 'fourth', 'fifth'] });
const recall = { question_type: 'fill_blank', question_text: 'Explain', correct_answer: 'correct' };
const create = (choice) => ({ name: 'Example', learning_mode: 'knowledge', cards: [{ term: 'Example', definition: 'Definition', questions: [mcq(choice), recall] }] });

for (const [label, text, valid] of [
  ['Latin boundary', 'x'.repeat(60), true], ['Latin over limit', 'x'.repeat(61), false],
  ['Chinese boundary', '中'.repeat(30), true], ['Chinese over limit', '中'.repeat(31), false],
  ['Japanese boundary', 'あ'.repeat(30), true], ['Korean boundary', '한'.repeat(30), true],
  ['full-width boundary', '！'.repeat(30), true], ['full-width over limit', '！'.repeat(31), false],
  ['mixed boundary', '中'.repeat(20) + 'x'.repeat(20), true], ['mixed over limit', '中'.repeat(20) + 'x'.repeat(21), false],
  ['combining characters', 'e\u0301'.repeat(60), true], ['astral characters', '😀'.repeat(60), true],
]) test(`MCP options follow the app display limit: ${label}`, async () => {
  assert.equal(displayLength(text) <= LIMITS.option, valid);
  // Avoid mixing writing systems in one question; the language check remains independent.
  const q = mcq(text);
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Hangul}]/u.test(text)) {
    if (/\p{Script=Hangul}/u.test(text)) { q.correct_answer = '정답'; q.options = ['정답', text, '다른것', '두번째', '세번째']; }
    else { q.correct_answer = '正确'; q.options = ['正确', text, '其他一', '其他二', '其他三']; }
  }
  const response = await call('create_lesson_with_practice', { ...create(text), cards: [{ ...create(text).cards[0], questions: [q, recall] }] });
  assert.equal(!!(response.error || response.result?.isError), !valid, JSON.stringify(response));
});

test('language kinds are accepted and invalid kinds rejected', async () => {
  for (const kind of ['word', 'phrase', 'grammar', 'invalid']) {
    const response = await call('create_lesson', { name: 'Italian', learning_mode: 'language', cards: [{ term: 'ciao', definition: 'hello', language_data: { kind } }] });
    assert.equal(!!(response.error || response.result?.isError), kind === 'invalid', JSON.stringify(response));
  }
});

test('overlong options are rejected before saving questions', async () => {
  const question = { ...mcq('x'.repeat(61)), card_id: id, card_revision: id };
  for (const [name, args] of [
    ['add_practice_questions', { lesson_id: id, questions: [question] }],
    ['replace_practice_question', { lesson_id: id, question_id: id, question }],
  ]) {
    const response = await call(name, args);
    assert.ok(response.error || response.result?.isError, JSON.stringify(response));
    assert.match(JSON.stringify(response), /60 display units/);
  }
});

test('normalizes a decomposed correct answer consistently with its option', async () => {
  const answer = 'e\u0301'.repeat(60);
  const question = { ...mcq('other'), correct_answer: answer, options: [answer, 'other', 'third', 'fourth', 'fifth'] };
  const response = await call('create_lesson_with_practice', { ...create('other'), cards: [{ ...create('other').cards[0], questions: [question, recall] }] });
  assert.equal(!!(response.error || response.result?.isError), false, JSON.stringify(response));
});

test('question tools advertise the display limit to MCP clients', async () => {
  const response = await handler.fetch(new Request('https://example.test/mcp', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  }));
  const raw = await response.text();
  const result = JSON.parse(raw.startsWith('event:') ? raw.split('\n').find(line => line.startsWith('data: ')).slice(6) : raw);
  for (const name of ['create_lesson_with_practice', 'add_cards_with_practice', 'add_practice_questions', 'replace_practice_question']) {
    const tool = result.result.tools.find(item => item.name === name);
    assert.ok(tool, name);
    assert.match(tool.description, /60 display units/);
    assert.match(tool.description, /100 display units/);
    assert.match(tool.description, /Chinese, Japanese, Korean/);
    assert.match(JSON.stringify(tool.inputSchema), /60 display units/);
  }
});

for (const [label, answer, valid] of [
  ['Latin boundary', 'x'.repeat(100), true], ['Latin over limit', 'x'.repeat(101), false],
  ['Chinese boundary', '中'.repeat(50), true], ['Chinese over limit', '中'.repeat(51), false],
  ['combining characters', 'e\u0301'.repeat(100), true],
]) test(`MCP recall answers follow the app display limit: ${label}`, async () => {
  assert.equal(displayLength(answer) <= LIMITS.typedMeaning, valid);
  const question = { ...recall, correct_answer: answer };
  const response = await call('create_lesson_with_practice', { ...create('other'), cards: [{ ...create('other').cards[0], questions: [mcq('other'), question] }] });
  assert.equal(!!(response.error || response.result?.isError), !valid, JSON.stringify(response));
});

test('recall answer limit applies to all question-writing tools', async () => {
  const question = { ...recall, correct_answer: '中'.repeat(51), card_id: id, card_revision: id };
  for (const [name, args] of [
    ['add_practice_questions', { lesson_id: id, questions: [question] }],
    ['replace_practice_question', { lesson_id: id, question_id: id, question }],
  ]) {
    const response = await call(name, args);
    assert.ok(response.error || response.result?.isError, JSON.stringify(response));
    assert.match(JSON.stringify(response), /100 display units/);
  }
});

test('MCP-authored questions survive the app revision and question selection checks', async () => {
  const choice = { question_type: 'mcq', question_text: '光合作用是什么？', correct_answer: '植物制造养分', options: ['植物制造养分', '细胞分裂', '水分蒸发', '岩石形成', '动物消化', '种子萌发'] };
  const writtenRecall = { question_type: 'fill_blank', question_text: '解释光合作用', correct_answer: '中'.repeat(50) };
  const input = { name: '科学', learning_mode: 'knowledge', cards: [{ term: '光合作用', definition: '植物制造养分', questions: [choice, writtenRecall] }] };
  const response = await call('create_lesson_with_practice', input);
  assert.equal(!!(response.error || response.result?.isError), false, JSON.stringify(response));
  const written = JSON.parse(response.result.content[0].text).p_cards[0].questions;
  const revision = 'c1f85f54-1559-42d2-88f1-c0f08ef7d86c';
  const rows = written.map(question => ({ ...question, term_id: id, explanation: null, source_revision: revision, terms: { content_revision: revision } }));
  assert.ok(rows.every(isCurrentPracticeQuestion));
  assert.ok(rows.every(row => !isCurrentPracticeQuestion({ ...row, terms: { content_revision: id } })));
  const selectedChoice = chooseSavedQuestion(rows, 'mcq', () => 0.5);
  assert.equal(selectedChoice.mode, 'mcq');
  assert.equal(selectedChoice.opts.length, 4);
  assert.equal(selectedChoice.opts[selectedChoice.correct], choice.correct_answer);
  assert.ok(selectedChoice.opts.every(option => choice.options.includes(option) && displayLength(option) <= LIMITS.option));
  const selectedRecall = chooseSavedQuestion(rows, 'recall', () => 0.5);
  assert.equal(selectedRecall.answer, writtenRecall.correct_answer);
  assert.equal(displayLength(selectedRecall.answer), LIMITS.typedMeaning);
  // Exercise the round builder as well as its saved-question parser: it can
  // filter otherwise valid rows before picking a question.
  const term = { id, lesson_id: id, term: '光合作用', definition: '植物制造养分', explanation: null, practiceQuestions: rows };
  const context = { modes: { flip: false, mcq: true, match: false, recall: true, listen: false, build: false }, topicByLesson: {}, pool: [term], random: () => 0 };
  const recognition = questionFor(term, 'recognize', context);
  assert.equal(recognition?.variant, 'saved');
  assert.equal(recognition.question.opts.length, 4);
  assert.equal(recognition.question.opts[recognition.question.correct], choice.correct_answer);
  const production = questionFor(term, 'produce', context);
  assert.equal(production?.variant, 'saved');
  assert.equal(production.question.answer, writtenRecall.correct_answer);
});

test('question freshness uses the revision fetched with the question, not an earlier lookup', async () => {
  const oldRevision = 'c1f85f54-1559-42d2-88f1-c0f08ef7d86c';
  const newRevision = 'c695b784-4294-439d-aabb-5e91125bd2cf';
  let questionSelect = '';
  const fake = {
    from(table) {
      const query = {
        select(fields) { if (table === 'questions') questionSelect = fields; return query; },
        eq() { return query; }, order() { return query; },
        async maybeSingle() { return { data: table === 'terms' ? { id, content_revision: oldRevision } : { id }, error: null }; },
        async range() { return { data: [{ id, source_revision: oldRevision, terms: { content_revision: newRevision } }], error: null }; },
      };
      return query;
    },
  };
  const localHandler = createMcpHandler(() => createMemqServer(proAccount(fake), 'owner'));
  const response = await localHandler.fetch(new Request('https://example.test/mcp', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_practice_questions', arguments: { lesson_id: id, card_id: id } } }),
  }));
  const raw = await response.text();
  const payload = JSON.parse(raw.startsWith('event:') ? raw.split('\n').find(line => line.startsWith('data: ')).slice(6) : raw);
  assert.match(questionSelect, /terms!inner\(content_revision\)/);
  const question = JSON.parse(payload.result.content[0].text).questions[0];
  assert.equal(question.is_stale, true);
  assert.equal('terms' in question, false);
});
