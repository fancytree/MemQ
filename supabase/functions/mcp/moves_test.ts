import { viewUri, type MemqViews } from './tools.ts';
import { assert, backend, call, coffee, kenya, moka, notMine, origins, press, said, send, theirs } from './fakeCards.ts';

// Moving cards between lessons, and merging one lesson into another:
// draft_card_moves shows the cards, move_cards moves the ticked ones.

const spanish = '5a5a5a5a-1111-4222-8333-944444444444';
const hola = 'c0ffee00-0000-4000-8000-000000000009';
const mokaAgain = 'c0ffee00-0000-4000-8000-000000000008';

/** The usual lessons, plus a language lesson with a card, and a second Moka pot
 *  card in Coffee origins: one Coffee brewing methods already has. */
function more() {
  const fake = backend();
  fake.lessons.push({ id: spanish, user_id: 'user-a', name: 'Spanish greetings', learning_mode: 'language', cover_style: null });
  fake.cards.push({ id: hola, lesson_id: spanish, term: 'Hola', definition: 'Hello.' });
  fake.cards.push({ id: mokaAgain, lesson_id: origins, term: 'moka pot ', definition: 'The stovetop one.' });
  return fake;
}

Deno.test('merging shows every card of the lesson, marks what the target has, and moves nothing', async () => {
  const fake = more();
  const result = await call(fake.client, 'draft_card_moves', { to_lesson_id: coffee, from_lesson_id: origins });
  assert(!result.isError, result.content[0].text);
  const view = result.structuredContent as { target: { id: string }; from: { id: string; name: string } | null; cards: Array<{ id: string; already_in_lesson: boolean; lesson_id: string }> };
  assert(view.target.id === coffee && view.from?.id === origins, JSON.stringify(view));
  assert(view.cards.map((card) => `${card.id}:${card.already_in_lesson}`).join() === `${kenya}:false,${mokaAgain}:true`, JSON.stringify(view.cards));
  const model = said(result);
  assert(model.moved === false && model.cards === 2 && model.already_in_lesson === 1 && model.merging === 'Coffee origins', JSON.stringify(model));
  assert(fake.updates.length === 0 && fake.deletes.length === 0, 'drafting moved something');
});

Deno.test('chosen cards can come from several lessons, and those already there are left out', async () => {
  const fake = more();
  const result = await call(fake.client, 'draft_card_moves', { to_lesson_id: origins, card_ids: [press, kenya, moka] });
  assert(!result.isError, result.content[0].text);
  const view = result.structuredContent as { from: unknown; lessons: Array<{ id: string }>; cards: Array<{ id: string }> };
  assert(view.from === null && view.cards.map((card) => card.id).join() === `${press},${moka}`, JSON.stringify(view));
  assert(view.lessons.map((lesson) => lesson.id).join() === coffee, JSON.stringify(view.lessons));
  const there = await call(fake.client, 'draft_card_moves', { to_lesson_id: origins, card_ids: [kenya] });
  assert(!there.isError && said(there).up_to_date === true, there.content[0].text);
});

Deno.test('only the person’s own lessons and cards, between lessons of one kind', async () => {
  const fake = more();
  const refusals: Array<[unknown, string]> = [
    [{ to_lesson_id: theirs, card_ids: [press] }, 'not accessible'],
    [{ to_lesson_id: origins, card_ids: [press, notMine] }, notMine],
    [{ to_lesson_id: origins, from_lesson_id: theirs }, 'not accessible'],
    [{ to_lesson_id: coffee, from_lesson_id: coffee }, 'into itself'],
    [{ to_lesson_id: coffee, from_lesson_id: spanish }, 'same kind'],
    [{ to_lesson_id: spanish, card_ids: [press] }, 'same kind'],
    [{ to_lesson_id: coffee, card_ids: [kenya], from_lesson_id: origins }, 'not both'],
    [{ to_lesson_id: coffee }, 'not both'],
  ];
  for (const [args, said] of refusals) {
    const result = await call(fake.client, 'draft_card_moves', args);
    assert(result.isError && result.content[0].text.includes(said), `${JSON.stringify(args)}: ${result.content[0].text}`);
  }
  assert(fake.updates.length === 0, 'a refused draft moved something');
});

Deno.test('moving keeps each card, its questions and progress with it, and takes only the person’s own', async () => {
  const fake = more();
  const result = await call(fake.client, 'move_cards', { to_lesson_id: coffee, card_ids: [kenya, mokaAgain, press, notMine] });
  assert(!result.isError, result.content[0].text);
  const answer = said(result);
  assert(answer.cards_moved === 2 && answer.already_there.join() === press && answer.not_found.join() === notMine, JSON.stringify(answer));
  // The same rows, in their new lesson: whatever is tied to the card goes with it.
  assert(fake.cards.find((card) => card.id === kenya)?.lesson_id === coffee && fake.cards.find((card) => card.id === mokaAgain)?.lesson_id === coffee, 'the cards did not move');
  assert(fake.cards.find((card) => card.id === notMine)?.lesson_id === theirs, 'someone else’s card moved');
  assert(fake.updates.every((row) => row.startsWith('terms:')) && fake.updates.length === 2, JSON.stringify(fake.updates));
  const wrongKind = await call(fake.client, 'move_cards', { to_lesson_id: spanish, card_ids: [press] });
  assert(wrongKind.isError && wrongKind.content[0].text.includes('same kind') && fake.updates.length === 2, wrongKind.content[0].text);
});

Deno.test('beside the view, moving is the person’s press and not the model’s call', async () => {
  const fake = backend();
  const views: MemqViews = { 'card-moves': '<!doctype html><title>move</title>', 'delete-confirm': '<!doctype html>' };
  type Listed = { name: string; annotations?: { readOnlyHint?: boolean }; _meta?: { ui?: { resourceUri?: string; visibility?: string[] } } };
  const tools = (await send(fake.client, 'tools/list', {}, views)).result?.tools as Listed[];
  const by = new Map(tools.map((tool) => [tool.name, tool]));
  assert(by.get('draft_card_moves')?._meta?.ui?.resourceUri === viewUri('card-moves', views['card-moves'] as string), 'the draft does not name its page');
  assert(by.get('draft_card_moves')?.annotations?.readOnlyHint === true, 'drafting is not marked as reading');
  assert(by.get('move_cards')?._meta?.ui?.visibility?.join() === 'app', 'move_cards is still the model’s to call beside the view');
});
