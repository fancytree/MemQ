import { viewUri, type MemqViews } from './tools.ts';
import { assert, backend, call, coffee, kenya, moka, notMine, origins, press, said, send, theirs } from './fakeCards.ts';

// Editing several cards of a lesson at once: draft_card_edits shows the edits,
// update_cards_with_practice saves the ticked ones, each with its new questions.

const spanish = '5a5a5a5a-1111-4222-8333-944444444444';
const hola = 'c0ffee00-0000-4000-8000-000000000009';
const choice = { question_type: 'mcq', question_text: 'Which one?', options: ['Right', 'Wrong one', 'Wrong two', 'Wrong three', 'Wrong four'], correct_answer: 'Right' };
const recall = { question_type: 'fill_blank', question_text: 'Name it.', correct_answer: 'Right' };
const questions = [choice, recall];

/** The usual lessons, with revisions and an explanation, plus a language lesson. */
function cards() {
  const fake = backend();
  for (const card of fake.cards) Object.assign(card, { explanation: null, language_data: null, content_revision: crypto.randomUUID() });
  Object.assign(fake.cards.find((card) => card.id === moka) as object, { explanation: 'Named after Mocha.' });
  fake.lessons.push({ id: spanish, user_id: 'user-a', name: 'Spanish greetings', learning_mode: 'language', cover_style: null });
  fake.cards.push({ id: hola, lesson_id: spanish, term: 'Hola', definition: 'Hello.', explanation: null, language_data: { kind: 'word', language_code: 'es-ES', example: 'Hola.' }, content_revision: crypto.randomUUID() });
  return fake;
}
const revision = (fake: ReturnType<typeof cards>, id: string) => fake.cards.find((card) => card.id === id)?.content_revision as string;

Deno.test('a draft keeps only what changes on each card, and saves nothing', async () => {
  const fake = cards();
  const result = await call(fake.client, 'draft_card_edits', { lesson_id: coffee, cards: [
    { card_id: press, term: 'French press', definition: 'Steeped four minutes, then pressed.', questions },
    { card_id: moka, explanation: '', questions },
  ] });
  assert(!result.isError, result.content[0].text);
  const view = result.structuredContent as { lesson: { id: string }; cards: Array<{ id: string; changes: Record<string, unknown>; questions: unknown[]; content_revision: string }> };
  assert(view.lesson.id === coffee && view.cards.length === 2, JSON.stringify(view));
  // The term is what it already was, so only the definition changes.
  assert(JSON.stringify(view.cards[0].changes) === '{"definition":"Steeped four minutes, then pressed."}' && view.cards[0].questions.length === 2, JSON.stringify(view.cards[0]));
  assert(JSON.stringify(view.cards[1].changes) === '{"explanation":null}', JSON.stringify(view.cards[1].changes));
  const model = said(result);
  assert(model.saved === false && model.cards[0].card_revision === revision(fake, press) && !('questions' in model.cards[0]), JSON.stringify(model));
  assert(fake.rpcCalls.length === 0 && fake.updates.length === 0, 'a draft saved something');
  const same = await call(fake.client, 'draft_card_edits', { lesson_id: coffee, cards: [{ card_id: press, term: 'French press', questions }] });
  assert(!same.isError && said(same).up_to_date === true, same.content[0].text);
});

Deno.test('language details are drafted as the fields that differ, and only in a language lesson', async () => {
  const fake = cards();
  const result = await call(fake.client, 'draft_card_edits', { lesson_id: spanish, cards: [{ card_id: hola, language_data: { language_code: 'es-ES', example: 'Hola, ¿qué tal?' }, questions }] });
  assert(!result.isError, result.content[0].text);
  const view = result.structuredContent as { cards: Array<{ changes: { language_data?: Record<string, unknown> } }> };
  assert(JSON.stringify(view.cards[0].changes.language_data) === '{"example":"Hola, ¿qué tal?"}', JSON.stringify(view.cards[0].changes));
  const wrongKind = await call(fake.client, 'draft_card_edits', { lesson_id: coffee, cards: [{ card_id: press, language_data: { example: 'x' }, questions }] });
  assert(wrongKind.isError && wrongKind.content[0].text.includes('language lesson'), wrongKind.content[0].text);
});

Deno.test('only cards of one of the person’s lessons, each once, with complete questions', async () => {
  const fake = cards();
  const refusals: Array<[unknown, string]> = [
    [{ lesson_id: coffee, cards: [{ card_id: kenya, term: 'Kenya AA', questions }] }, kenya],
    [{ lesson_id: theirs, cards: [{ card_id: notMine, term: 'Mine', questions }] }, 'not accessible'],
    [{ lesson_id: coffee, cards: [{ card_id: press, term: 'A', questions }, { card_id: press, term: 'B', questions }] }, 'once'],
    [{ lesson_id: coffee, cards: [{ card_id: press, term: 'A', questions: [choice] }] }, 'recall'],
    [{ lesson_id: coffee, cards: [{ card_id: press, questions }] }, 'at least one field'],
  ];
  for (const [args, said] of refusals) {
    const result = await call(fake.client, 'draft_card_edits', args);
    assert(result.isError && result.content[0].text.includes(said), `${JSON.stringify(args).slice(0, 120)}: ${result.content[0].text}`);
  }
});

Deno.test('saving takes each card on its own, with its questions, and refuses one that changed since', async () => {
  const fake = cards();
  const stale = crypto.randomUUID();
  const result = await call(fake.client, 'update_cards_with_practice', { lesson_id: coffee, cards: [
    { card_id: press, card_revision: revision(fake, press), definition: 'Steeped four minutes, then pressed.', questions },
    { card_id: moka, card_revision: stale, term: 'Stovetop pot', questions },
  ] });
  assert(!result.isError, result.content[0].text);
  const answer = said(result);
  assert(answer.cards_saved === 1 && answer.results[0].saved === true && answer.results[1].saved === false && /changed since/.test(answer.results[1].error), JSON.stringify(answer));
  assert(fake.rpcCalls.length === 1 && (fake.rpcCalls[0].args.p_questions as unknown[]).length === 2, JSON.stringify(fake.rpcCalls));
  assert(fake.cards.find((card) => card.id === press)?.definition === 'Steeped four minutes, then pressed.' && fake.cards.find((card) => card.id === moka)?.term === 'Moka pot', 'the wrong cards changed');
  const elsewhere = said(await call(fake.client, 'update_cards_with_practice', { lesson_id: origins, cards: [{ card_id: press, card_revision: revision(fake, press), term: 'X', questions }] }));
  assert(elsewhere.cards_saved === 0 && elsewhere.results[0].error.includes('not found'), JSON.stringify(elsewhere));
});

Deno.test('beside the view, saving is the person’s press and not the model’s call', async () => {
  const fake = backend();
  const views: MemqViews = { 'card-edits': '<!doctype html><title>edits</title>' };
  type Listed = { name: string; annotations?: { readOnlyHint?: boolean }; _meta?: { ui?: { resourceUri?: string; visibility?: string[] } } };
  const tools = (await send(fake.client, 'tools/list', {}, views)).result?.tools as Listed[];
  const by = new Map(tools.map((tool) => [tool.name, tool]));
  assert(by.get('draft_card_edits')?._meta?.ui?.resourceUri === viewUri('card-edits', views['card-edits'] as string), 'the draft does not name its page');
  assert(by.get('draft_card_edits')?.annotations?.readOnlyHint === true, 'drafting is not marked as reading');
  assert(by.get('update_cards_with_practice')?._meta?.ui?.visibility?.join() === 'app', 'saving is still the model’s to call beside the view');
});
