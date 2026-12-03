import type { MemqViews } from './tools.ts';
import { viewUri } from './tools.ts';
import { assert, backend, call, coffee, kenya, moka, notMine, origins, picture, press, said, send, theirs } from './fakeCards.ts';

// Deleting lessons and cards: confirm_delete shows what would go, and the person
// deletes what they left ticked with delete_lessons or delete_cards.

Deno.test('asking before deleting lessons names each, with its cards and cover, and deletes nothing', async () => {
  const fake = backend();
  const result = await call(fake.client, 'confirm_delete', { lesson_ids: [origins, coffee] });
  assert(!result.isError, result.content[0].text);
  const view = result.structuredContent as { kind: string; lessons: Array<{ id: string; name: string; cards: number; cover_url: string | null }> };
  assert(view.kind === 'lessons' && view.lessons.map((lesson) => lesson.id).join() === `${origins},${coffee}`, JSON.stringify(view));
  assert(view.lessons[0].cards === 1 && view.lessons[1].cards === 2, 'the cards that would go were not counted');
  assert(view.lessons[1].cover_url?.includes(picture) && view.lessons[0].cover_url === null, 'the picture cover was not linked');
  const model = said(result);
  assert(model.deleted === false && model.lessons[1].cards === 2 && !JSON.stringify(model).includes('storage.example.test'), JSON.stringify(model));
  assert(fake.deletes.length === 0, 'asking deleted something');
});

Deno.test('asking before deleting cards takes them from several lessons, each under its own', async () => {
  const fake = backend();
  const result = await call(fake.client, 'confirm_delete', { card_ids: [kenya, press] });
  assert(!result.isError, result.content[0].text);
  const view = result.structuredContent as { kind: string; cards: Array<{ id: string; term: string; lesson_id: string }>; lessons: Array<{ id: string; name: string; user_id?: string }> };
  assert(view.kind === 'cards' && view.cards.map((card) => `${card.term}@${card.lesson_id}`).join() === `Kenya@${origins},French press@${coffee}`, JSON.stringify(view.cards));
  assert(view.lessons.length === 2 && view.lessons.every((lesson) => lesson.user_id === undefined), JSON.stringify(view.lessons));
  assert(fake.deletes.length === 0, 'asking deleted something');
});

Deno.test('only the person’s own lessons and cards are offered, one kind at a time', async () => {
  const fake = backend();
  const lesson = await call(fake.client, 'confirm_delete', { lesson_ids: [coffee, theirs] });
  assert(lesson.isError && lesson.content[0].text.includes(theirs) && !lesson.content[0].text.includes(coffee), lesson.content[0].text);
  const card = await call(fake.client, 'confirm_delete', { card_ids: [press, notMine] });
  assert(card.isError && card.content[0].text.includes(notMine), card.content[0].text);
  assert((await call(fake.client, 'confirm_delete', { lesson_ids: [coffee], card_ids: [kenya] })).isError, 'lessons and cards were asked about together');
  assert((await call(fake.client, 'confirm_delete', { lesson_ids: [coffee, coffee] })).isError, 'a lesson was named twice');
  assert((await call(fake.client, 'confirm_delete', {})).isError, 'nothing was asked about');
});

Deno.test('deleting lessons needs the confirmation, takes only the person’s own, and clears their pictures', async () => {
  const fake = backend();
  assert((await call(fake.client, 'delete_lessons', { lesson_ids: [coffee], confirm: false })).isError, 'an unconfirmed deletion was accepted');
  assert(fake.deletes.length === 0, 'an unconfirmed deletion deleted something');
  const result = await call(fake.client, 'delete_lessons', { lesson_ids: [coffee, theirs], confirm: true });
  assert(!result.isError, result.content[0].text);
  const answer = said(result);
  assert(answer.lessons_deleted === 1 && answer.deleted[0].id === coffee && answer.not_found.join() === theirs, JSON.stringify(answer));
  assert(fake.lessons.some((lesson) => lesson.id === theirs) && !fake.cards.some((card) => card.lesson_id === coffee), 'the wrong lessons went');
  assert(!fake.files.some((path) => path.includes(coffee)) && fake.files.some((path) => path.includes(origins)), JSON.stringify(fake.files));
});

Deno.test('deleting cards takes only the person’s own, and their lessons stay', async () => {
  const fake = backend();
  const result = await call(fake.client, 'delete_cards', { card_ids: [moka, kenya, notMine], confirm: true });
  assert(!result.isError, result.content[0].text);
  const answer = said(result);
  assert(answer.cards_deleted === 2 && answer.not_found.join() === notMine, JSON.stringify(answer));
  assert(fake.cards.map((card) => card.id).join() === `${press},${notMine}` && fake.lessons.length === 3, 'the wrong cards went');
  const none = said(await call(fake.client, 'delete_cards', { card_ids: [notMine], confirm: true }));
  assert(none.cards_deleted === 0 && fake.cards.some((card) => card.id === notMine), JSON.stringify(none));
});

Deno.test('beside the view, deleting is the person’s press and not the model’s call', async () => {
  const fake = backend();
  const views: MemqViews = { 'card-drafts': '<!doctype html>', 'card-edit': '<!doctype html>', 'lesson-edits': '<!doctype html>', 'question-update': '<!doctype html>', 'delete-confirm': '<!doctype html><title>delete</title>' };
  type Listed = { name: string; annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean }; _meta?: { ui?: { resourceUri?: string; visibility?: string[] } } };
  const tools = (await send(fake.client, 'tools/list', {}, views)).result?.tools as Listed[];
  const by = new Map(tools.map((tool) => [tool.name, tool]));
  assert(by.get('confirm_delete')?._meta?.ui?.resourceUri === viewUri('delete-confirm', views['delete-confirm'] as string), 'the confirmation does not name its page');
  assert(by.get('confirm_delete')?.annotations?.readOnlyHint === true, 'asking is not marked as reading');
  for (const name of ['delete_lessons', 'delete_cards']) {
    assert(by.get(name)?._meta?.ui?.visibility?.join() === 'app' && by.get(name)?.annotations?.destructiveHint === true, `${name} is still the model’s to call beside the view`);
  }
  assert(!by.has('delete_lesson') && !by.has('delete_card'), 'the one-at-a-time tools are still there');
});
