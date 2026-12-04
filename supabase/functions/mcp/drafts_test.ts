import { createMcpHandler } from 'npm:@modelcontextprotocol/server@^2.0.0';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@^2';
import { createMemqServer, VIEW_MIME, viewUri, type MemqViews } from './tools.ts';
import { memqViews } from '../_shared/memqViews.ts';
import { allowance, allowanceTable, type Allowance } from './fakeAllowance.ts';

function assert(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message); }

const lesson = 'fcb0cc9d-94a1-4d66-a748-830fc44fbaee';
const foreign = '0b1c2d3e-4f50-4a61-8b72-9c83d4e5f607';
const french = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const moka = 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e';
const frenchNow = 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e7f';
const mokaNow = 'd4e5f6a7-b8c9-4d0e-9f2a-3b4c5d6e7f80';
const before = 'e5f6a7b8-c9d0-4e1f-a03b-4c5d6e7f8091';

type Card = { id: string; term: string; definition: string; explanation: string | null; language_data: unknown; content_revision: string; questions: Array<{ source_revision: string }> };

/** One lesson of user-a's with two cards. French press was edited after its
 *  questions were written; Moka pot's questions are current. */
function backend(options: { mode?: 'knowledge' | 'language'; cards?: Card[] } = {}, saves: Allowance = allowance()) {
  const cards: Card[] = options.cards ?? [
    { id: french, term: 'French press', definition: 'Coarse grounds steeped four minutes, then pressed.', explanation: null, language_data: null, content_revision: frenchNow, questions: [{ source_revision: before }] },
    { id: moka, term: 'Moka pot', definition: 'Steam pressure pushes water up through the grounds.', explanation: null, language_data: null, content_revision: mokaNow, questions: [{ source_revision: mokaNow }] },
  ];
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const touched: string[] = [];
  const client = {
    rpc: (name: string, args: Record<string, unknown>) => {
      rpcCalls.push({ name, args });
      return Promise.resolve({ data: { ok: true }, error: null });
    },
    from(table: string) {
      if (table === 'profiles' || table === 'ai_usage') return allowanceTable(table, saves);
      const filters: Record<string, unknown> = {};
      let within: string[] | null = null;
      const rows = () => {
        if (table === 'lessons') return filters.id === lesson && filters.user_id === 'user-a' ? [{ id: lesson, name: 'Coffee brewing methods', learning_mode: options.mode ?? 'knowledge' }] : [];
        if (filters.lesson_id !== lesson) return [];
        return cards.filter((card) => (filters.id === undefined || card.id === filters.id) && (!within || within.includes(card.id)));
      };
      const q = {
        select() { return q; },
        eq(key: string, value: unknown) { filters[key] = value; return q; },
        in(_key: string, values: string[]) { within = values; return q; },
        order() { return q; },
        range(start: number, end: number) { return Promise.resolve({ data: rows().slice(start, end + 1), error: null }); },
        maybeSingle() { return Promise.resolve({ data: rows()[0] ?? null, error: null }); },
        update() { touched.push(`update ${table}`); return q; },
        delete() { touched.push(`delete ${table}`); return q; },
        insert() { touched.push(`insert ${table}`); return { select: () => Promise.resolve({ data: [], error: null }) }; },
        // A filtered read with no terminal call, as `.in()` is used.
        then(resolve: (value: { data: unknown; error: null }) => void) { resolve({ data: rows(), error: null }); },
      };
      return q;
    },
  } as unknown as SupabaseClient;
  /** Nothing was written: no RPC, and no insert, update or delete on any table. */
  const untouched = () => rpcCalls.length === 0 && touched.length === 0;
  return { client, rpcCalls, untouched, saves };
}

async function send(client: SupabaseClient, method: string, params: unknown, views?: MemqViews) {
  const handler = createMcpHandler(() => createMemqServer(client, 'user-a', views));
  const response = await handler.fetch(new Request('http://localhost/mcp', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  }));
  const text = await response.text();
  const json = text.trimStart().startsWith('{') ? text : (text.split('\n').find((line) => line.startsWith('data: ')) ?? '').slice(6);
  return JSON.parse(json) as { result?: Record<string, unknown>; error?: { message: string } };
}
async function call(client: SupabaseClient, name: string, args: unknown) {
  const reply = await send(client, 'tools/call', { name, arguments: args });
  const result = (reply.result ?? {}) as { content?: Array<{ text: string }>; structuredContent?: Record<string, unknown>; isError?: boolean };
  return { text: result.content?.[0]?.text ?? reply.error?.message ?? '', view: result.structuredContent, failed: !!result.isError || !!reply.error };
}

const choice = { question_type: 'mcq', question_text: 'How is a siphon brewed?', options: ['Vapour pressure', 'Cold steeping', 'A paper cone', 'A metal basket', 'A cloth bag'], correct_answer: 'Vapour pressure' };
const recall = { question_type: 'fill_blank', question_text: 'What moves the water up in a siphon?', correct_answer: 'Vapour pressure' };
const siphon = { term: 'Siphon', definition: 'Vapour pressure moves water up, then a vacuum draws it back.', questions: [choice, recall] };

Deno.test('a draft for a new lesson writes nothing and keeps the cards out of what the model reads', async () => {
  const fake = backend();
  const reply = await call(fake.client, 'draft_cards', { name: 'Coffee at home', cards: [siphon] });
  assert(!reply.failed && fake.untouched(), `a draft must not write: ${reply.text}`);
  const told = JSON.parse(reply.text);
  assert(told.saved === false && told.drafted === 1, reply.text);
  assert(!reply.text.includes('vacuum'), 'the model was handed back the cards it wrote');
  const view = reply.view as { target: { kind: string; name: string; learning_mode: string }; cards: Array<{ id: string; term: string; already_in_lesson: boolean; questions: unknown[] }> };
  assert(view.target.kind === 'new' && view.target.name === 'Coffee at home' && view.target.learning_mode === 'knowledge', JSON.stringify(view.target));
  assert(view.cards.length === 1 && view.cards[0].id === 'd1' && view.cards[0].questions.length === 2 && !view.cards[0].already_in_lesson, JSON.stringify(view.cards));
});

Deno.test('a new lesson’s draft carries the deadline the person gave; a lesson they have keeps its own', async () => {
  const fake = backend();
  const reply = await call(fake.client, 'draft_cards', { name: 'Coffee at home', deadline: '2027-01-15T00:00:00+01:00', cards: [siphon] });
  assert(!reply.failed && fake.untouched(), reply.text);
  assert((reply.view as { target: { deadline?: string } }).target.deadline === '2027-01-15T00:00:00+01:00', JSON.stringify(reply.view));
  const existing = await call(fake.client, 'draft_cards', { lesson_id: lesson, deadline: '2027-01-15T00:00:00+01:00', cards: [siphon] });
  assert(existing.failed && existing.text.includes('draft_lesson_edits'), existing.text);
});

Deno.test('a draft for a lesson they have marks what it would repeat, whatever the capitals', async () => {
  const fake = backend();
  const again = { ...siphon, term: 'french PRESS' };
  const reply = await call(fake.client, 'draft_cards', { lesson_id: lesson, cards: [siphon, again] });
  assert(!reply.failed && fake.untouched(), reply.text);
  const told = JSON.parse(reply.text);
  assert(Array.isArray(told.already_in_lesson) && told.already_in_lesson.length === 1 && told.already_in_lesson[0] === 'french PRESS', reply.text);
  assert(told.next.includes('add_cards_with_practice'), 'a text-only host was not told how to save into the lesson');
  const view = reply.view as { target: { kind: string; lesson_name: string }; cards: Array<{ already_in_lesson: boolean }> };
  assert(view.target.kind === 'existing' && view.target.lesson_name === 'Coffee brewing methods', JSON.stringify(view.target));
  assert(view.cards[0].already_in_lesson === false && view.cards[1].already_in_lesson === true, JSON.stringify(view.cards));
});

Deno.test('a draft needs exactly one place to go, an owned lesson, and details that fit its kind', async () => {
  const fake = backend();
  assert((await call(fake.client, 'draft_cards', { cards: [siphon] })).failed, 'a draft with nowhere to go was accepted');
  assert((await call(fake.client, 'draft_cards', { lesson_id: lesson, name: 'Both', cards: [siphon] })).failed, 'a draft with two places to go was accepted');
  const elsewhere = await call(fake.client, 'draft_cards', { lesson_id: foreign, cards: [siphon] });
  assert(elsewhere.failed && elsewhere.text.includes('not accessible'), elsewhere.text);
  const worded = { ...siphon, language_data: { language_code: 'it-IT' } };
  const mismatch = await call(fake.client, 'draft_cards', { lesson_id: lesson, cards: [worded] });
  assert(mismatch.failed && mismatch.text.includes('require a language lesson'), mismatch.text);
  assert(fake.untouched(), 'a refused draft wrote something');
});

Deno.test('a proposed edit shows the card as it is beside what would change, and saves nothing', async () => {
  const fake = backend();
  const reply = await call(fake.client, 'draft_card_edit', { lesson_id: lesson, card_id: french, definition: 'Coarse grounds steeped four minutes, then pressed with a mesh plunger.', questions: [choice, recall] });
  assert(!reply.failed && fake.untouched(), reply.text);
  const view = reply.view as { card: { term: string; definition: string }; changes: Record<string, unknown>; questions: unknown[] };
  assert(view.card.term === 'French press' && view.card.definition.endsWith('then pressed.'), JSON.stringify(view.card));
  assert(Object.keys(view.changes).join() === 'definition' && view.questions.length === 2, JSON.stringify(view.changes));
  const nothing = await call(fake.client, 'draft_card_edit', { lesson_id: lesson, card_id: french, questions: [choice, recall] });
  assert(nothing.failed, 'an edit that changes nothing was accepted');
});

Deno.test('an edit is saved with its questions in one call', async () => {
  const fake = backend();
  const reply = await call(fake.client, 'update_card_with_practice', { lesson_id: lesson, card_id: french, term: 'French press (cafetière)', questions: [choice, recall] });
  assert(!reply.failed && fake.rpcCalls.length === 1 && fake.rpcCalls[0].name === 'mcp_update_card_with_practice', reply.text);
  const sent = fake.rpcCalls[0].args as { p_changes: Record<string, unknown>; p_questions: unknown[] };
  assert(Object.keys(sent.p_changes).join() === 'term' && sent.p_questions.length === 2, JSON.stringify(sent));
});

Deno.test('only cards with no current question are listed as needing them', async () => {
  const fake = backend();
  const reply = await call(fake.client, 'list_cards_needing_questions', { lesson_id: lesson });
  const told = JSON.parse(reply.text) as { cards: Array<Record<string, unknown>> };
  assert(told.cards.length === 1 && told.cards[0].id === french && told.cards[0].content_revision === frenchNow, reply.text);
  assert(!('questions' in told.cards[0]), 'the listing carried the questions it was judged by');
});

Deno.test('a question update is shown for cards as they read now, and refused for a card that has moved on', async () => {
  const fake = backend();
  const reply = await call(fake.client, 'draft_question_update', { lesson_id: lesson, cards: [{ card_id: french, card_revision: frenchNow, questions: [choice, recall] }] });
  assert(!reply.failed && fake.untouched(), reply.text);
  const view = reply.view as { lesson: { name: string }; cards: Array<{ term: string; definition: string; questions: unknown[] }> };
  assert(view.cards.length === 1 && view.cards[0].term === 'French press' && view.cards[0].questions.length === 2, JSON.stringify(view));
  // The view draws the lesson's cover as the app does.
  assert('learning_mode' in view.lesson && 'cover_style' in view.lesson && 'cover_url' in view.lesson, JSON.stringify(view.lesson));
  const late = await call(fake.client, 'draft_question_update', { lesson_id: lesson, cards: [{ card_id: french, card_revision: before, questions: [choice, recall] }] });
  assert(late.failed && late.text.includes('changed'), late.text);
  const twice = await call(fake.client, 'draft_question_update', { lesson_id: lesson, cards: [{ card_id: french, card_revision: frenchNow, questions: [choice, recall] }, { card_id: french, card_revision: frenchNow, questions: [choice, recall] }] });
  assert(twice.failed, 'one card was accepted twice in a batch');
});

Deno.test('nothing to update is only said when it is true', async () => {
  const waiting = backend();
  const early = await call(waiting.client, 'draft_question_update', { lesson_id: lesson, cards: [] });
  assert(early.failed && early.text.includes('1 cards'), early.text);
  const settled = backend({ cards: [{ id: moka, term: 'Moka pot', definition: 'Steam pressure.', explanation: null, language_data: null, content_revision: mokaNow, questions: [{ source_revision: mokaNow }] }] });
  const reply = await call(settled.client, 'draft_question_update', { lesson_id: lesson, cards: [] });
  assert(!reply.failed && JSON.parse(reply.text).up_to_date === true, reply.text);
  const view = reply.view as { lesson: { name: string }; cards: unknown[] };
  assert(view.cards.length === 0 && view.lesson.name === 'Coffee brewing methods', JSON.stringify(view));
});

Deno.test('questions are replaced for a whole batch in one call', async () => {
  const fake = backend();
  const reply = await call(fake.client, 'replace_card_questions', { lesson_id: lesson, cards: [{ card_id: french, card_revision: frenchNow, questions: [choice, recall] }] });
  assert(!reply.failed && fake.rpcCalls.length === 1 && fake.rpcCalls[0].name === 'mcp_replace_card_questions', reply.text);
  assert((await call(fake.client, 'replace_card_questions', { lesson_id: lesson, cards: [] })).failed, 'an empty replacement was accepted');
});

type Listed = { name: string; annotations?: { readOnlyHint?: boolean }; _meta?: { ui?: { resourceUri?: string; visibility?: string[] } } };

Deno.test('without views every tool is offered to the model and nothing points at a page', async () => {
  const fake = backend();
  const tools = (await send(fake.client, 'tools/list', {})).result?.tools as Listed[];
  assert(tools.length === 29, `expected 29 tools, saw ${tools.length}`);
  assert(tools.every((tool) => !tool._meta?.ui), 'a tool was tied to a view that does not exist');
});

Deno.test('with views, drafts carry their page and whatever writes is left to the view', async () => {
  const fake = backend();
  const views: MemqViews = { 'card-drafts': '<!doctype html><title>drafts</title>', 'card-edit': '<!doctype html>', 'lesson-edits': '<!doctype html>', 'question-update': '<!doctype html>', 'delete-confirm': '<!doctype html>', 'card-moves': '<!doctype html>', 'card-edits': '<!doctype html>', 'lesson-list': '<!doctype html>', 'lesson-detail': '<!doctype html>' };
  const tools = (await send(fake.client, 'tools/list', {}, views)).result?.tools as Listed[];
  const by = new Map(tools.map((tool) => [tool.name, tool]));
  assert(by.get('draft_cards')?._meta?.ui?.resourceUri === viewUri('card-drafts', views['card-drafts'] as string), 'the draft does not name its page');
  assert(by.get('confirm_delete')?._meta?.ui?.resourceUri === viewUri('delete-confirm', views['delete-confirm'] as string), 'the confirmation does not name its page');
  // Every writer is left to a view, except update_lesson: a lesson's kind has no
  // view, and the host asks the person to approve it.
  const noViewYet = new Set(['update_lesson', 'add_practice_questions', 'replace_practice_question', 'delete_practice_question']);
  for (const tool of tools) {
    const writes = tool.annotations?.readOnlyHint !== true;
    const forViewOnly = tool._meta?.ui?.visibility?.join() === 'app';
    assert((writes && !noViewYet.has(tool.name)) === forViewOnly, `${tool.name}: a tool that ${writes ? 'writes' : 'only reads'} is ${forViewOnly ? 'hidden from' : 'offered to'} the model`);
  }
  const listed = (await send(fake.client, 'resources/list', {}, views)).result?.resources as Array<{ uri: string; mimeType: string }>;
  assert(listed.length === 9 && listed.every((resource) => resource.uri.startsWith('ui://memq/') && resource.mimeType === VIEW_MIME), JSON.stringify(listed));
  const page = (await send(fake.client, 'resources/read', { uri: viewUri('card-drafts', views['card-drafts'] as string) }, views)).result?.contents as Array<{ text: string; mimeType: string; _meta?: { ui?: { prefersBorder?: boolean } } }>;
  assert(page[0].mimeType === VIEW_MIME && page[0].text.includes('<title>drafts</title>'), JSON.stringify(page));
  assert(page[0]._meta?.ui?.prefersBorder === true, 'the page asks the host for no frame');
});

Deno.test('an older address of a page is read as the page as it is now', async () => {
  const fake = backend();
  const views: MemqViews = { 'card-drafts': '<!doctype html><title>today</title>' };
  for (const uri of ['ui://memq/card-drafts/00000000', 'ui://memq/card-drafts', viewUri('card-drafts', views['card-drafts'] as string)]) {
    const page = (await send(fake.client, 'resources/read', { uri }, views)).result?.contents as Array<{ uri: string; text: string }> | undefined;
    assert(page?.[0]?.text.includes('<title>today</title>') && page[0].uri === uri, `${uri} was not read as today's page`);
  }
  const listed = (await send(fake.client, 'resources/list', {}, views)).result?.resources as Array<{ uri: string }>;
  assert(listed.length === 1 && listed[0].uri === viewUri('card-drafts', views['card-drafts'] as string), `listed ${JSON.stringify(listed)}`);
});

Deno.test('a changed page gets a new address, so a host cannot keep showing the old one', () => {
  const one = viewUri('card-drafts', '<!doctype html><p>one</p>');
  assert(one === viewUri('card-drafts', '<!doctype html><p>one</p>') && /^ui:\/\/memq\/card-drafts\/[0-9a-f]{8}$/.test(one), one);
  assert(one !== viewUri('card-drafts', '<!doctype html><p>two</p>'), 'two pages share an address');
});

Deno.test('one view at a time: only the tools that save from a supplied view leave the model', async () => {
  const fake = backend();
  const tools = (await send(fake.client, 'tools/list', {}, { 'card-drafts': '<!doctype html>' })).result?.tools as Listed[];
  const by = new Map(tools.map((tool) => [tool.name, tool]));
  assert(by.get('draft_cards')?._meta?.ui?.resourceUri === viewUri('card-drafts', '<!doctype html>'), 'the supplied page was not tied to its tool');
  assert(!by.get('confirm_delete')?._meta?.ui?.resourceUri, 'a tool was tied to a page nobody supplied');
  for (const name of ['create_lesson_with_practice', 'add_cards_with_practice', 'create_lesson', 'add_cards']) {
    assert(by.get(name)?._meta?.ui?.visibility?.join() === 'app', `${name} is still offered to the model beside the drafts view`);
  }
  for (const name of ['delete_lessons', 'delete_cards', 'update_card_with_practice', 'replace_card_questions', 'update_lesson']) {
    assert(!by.get(name)?._meta?.ui?.visibility, `${name} was taken from the model before its view exists`);
  }
});

Deno.test('the server introduces itself with its own icon, small enough for a host to show', async () => {
  const fake = backend();
  const reply = await send(fake.client, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  const info = reply.result?.serverInfo as { name: string; icons?: Array<{ src: string; mimeType: string; sizes?: string[] }> };
  const icon = info.icons?.[0];
  assert(info.name === 'MemQ' && icon, `no icon in ${JSON.stringify(info).slice(0, 200)}`);
  assert(icon.mimeType === 'image/png' && icon.src.startsWith('data:image/png;base64,'), 'the icon is not an embedded PNG');
  const bytes = atob(icon.src.slice('data:image/png;base64,'.length));
  // Claude shows only an embedded PNG or JPEG of 64 to 128 px and under 10 KB.
  assert(bytes.length < 10_000, `the icon is ${bytes.length} bytes`);
  const width = (bytes.charCodeAt(16) << 24 | bytes.charCodeAt(17) << 16 | bytes.charCodeAt(18) << 8 | bytes.charCodeAt(19)) >>> 0;
  const height = (bytes.charCodeAt(20) << 24 | bytes.charCodeAt(21) << 16 | bytes.charCodeAt(22) << 8 | bytes.charCodeAt(23)) >>> 0;
  assert(width === 128 && height === 128 && icon.sizes?.join() === '128x128', `the icon is ${width}x${height}`);
});

Deno.test('the drafts page served is the one in views/, and ready for a host', async () => {
  const source = await Deno.readTextFile(new URL('../_shared/views/card-drafts.html', import.meta.url));
  // Built as written, with its shared parts set in where it says @include.
  assert(source.split(/^.*@include .*$/m).every((part) => memqViews['card-drafts'].includes(part)), 'memqViews.ts is out of date: run node scripts/build-mcp-views.mjs');
  // Nothing outside the page is fetched: the default policy allows none of it.
  assert(!/<(script|link|img|iframe)[^>]+(src|href)=["']?(https?:)?\/\//i.test(source), 'the page loads something from elsewhere');
  // Card text is set as text: the only markup parsed is the page's own drawings.
  const markup = source.match(/[^\n]*innerHTML[^\n]*/g) ?? [];
  assert(markup.length === 1 && /key === 'svg'\) node\.innerHTML = value;/.test(markup[0]), `the page writes markup outside its fixed drawings: ${markup.join(' | ')}`);
  assert(!/insertAdjacentHTML|outerHTML|document\.write/.test(source), 'the page writes markup another way');
  const fake = backend();
  const tools = (await send(fake.client, 'tools/list', {}, memqViews)).result?.tools as Listed[];
  assert(tools.find((tool) => tool.name === 'draft_cards')?._meta?.ui?.resourceUri === viewUri('card-drafts', memqViews['card-drafts']), 'the built views were not offered');
});

Deno.test('every page served is self-contained, includes its shared parts, and writes no markup of its own', () => {
  for (const [name, page] of Object.entries(memqViews)) {
    assert(!/@include /.test(page), `${name}: a shared part was not set in (run node scripts/build-mcp-views.mjs)`);
    assert(!/<(script|link|img|iframe)[^>]+(src|href)=["']?(https?:)?\/\//i.test(page), `${name}: the page loads something from elsewhere`);
    const markup = page.match(/[^\n]*innerHTML[^\n]*/g) ?? [];
    assert(markup.length === 1 && /key === 'svg'\) node\.innerHTML = value;/.test(markup[0]), `${name}: the page writes markup outside its fixed drawings: ${markup.join(' | ')}`);
    assert(!/insertAdjacentHTML|outerHTML|document\.write/.test(page), `${name}: the page writes markup another way`);
  }
});

Deno.test('with the card-edit view, saving an edit leaves the model and the draft names its page', async () => {
  const fake = backend();
  const tools = (await send(fake.client, 'tools/list', {}, memqViews)).result?.tools as Listed[];
  const by = new Map(tools.map((tool) => [tool.name, tool]));
  assert(by.get('draft_card_edit')?._meta?.ui?.resourceUri === viewUri('card-edit', memqViews['card-edit']), 'the edit draft does not name its page');
  for (const name of ['update_card', 'update_card_with_practice']) {
    assert(by.get(name)?._meta?.ui?.visibility?.join() === 'app', `${name} is still offered to the model`);
  }
});
