import { viewUri, type MemqViews } from './tools.ts';
import { assert, backend, call, coffee, moka, origins, picture, press, said, send, theirs } from './fakeCards.ts';

// Showing the person their lessons: show_lessons draws them in the lesson-list
// view, all of them or the ones named, and changes nothing.

Deno.test('all of the person’s lessons are shown, with their cards counted and covers linked', async () => {
  const fake = backend();
  const result = await call(fake.client, 'show_lessons', {});
  assert(!result.isError, result.content[0].text);
  const view = result.structuredContent as { lessons: Array<{ id: string; cards: number; cover_url: string | null }>; more: boolean };
  assert(view.lessons.map((lesson) => lesson.id).join() === `${coffee},${origins}` && view.more === false, JSON.stringify(view));
  assert(view.lessons[0].cards === 2 && view.lessons[1].cards === 1, 'the cards were not counted');
  assert(view.lessons[0].cover_url?.includes(picture) && view.lessons[1].cover_url === null, 'the picture cover was not linked');
  const model = said(result);
  assert(model.shown === true && model.lessons.length === 2 && !JSON.stringify(model).includes('storage.example.test'), JSON.stringify(model));
  assert(fake.updates.length === 0 && fake.deletes.length === 0, 'showing changed something');
});

Deno.test('named lessons are shown in the order given, and only the person’s own', async () => {
  const fake = backend();
  const some = await call(fake.client, 'show_lessons', { lesson_ids: [origins, coffee] });
  assert(!some.isError && (some.structuredContent as { lessons: Array<{ id: string }> }).lessons.map((lesson) => lesson.id).join() === `${origins},${coffee}`, some.content[0].text);
  const foreign = await call(fake.client, 'show_lessons', { lesson_ids: [coffee, theirs] });
  assert(foreign.isError && foreign.content[0].text.includes(theirs), foreign.content[0].text);
  assert((await call(fake.client, 'show_lessons', { lesson_ids: [coffee, coffee] })).isError, 'a lesson was named twice');
});

Deno.test('with no lessons, the model is told to offer to make one', async () => {
  const fake = backend();
  fake.lessons.splice(0, fake.lessons.length, ...fake.lessons.filter((lesson) => lesson.user_id !== 'user-a'));
  const result = await call(fake.client, 'show_lessons', {});
  assert(!result.isError && (result.structuredContent as { lessons: unknown[] }).lessons.length === 0, result.content[0].text);
  assert(/no lessons yet/.test(said(result).next), JSON.stringify(said(result)));
});

Deno.test('showing lessons names its page, and listing them for the model shows nothing', async () => {
  const fake = backend();
  const views: MemqViews = { 'lesson-list': '<!doctype html><title>lessons</title>' };
  type Listed = { name: string; annotations?: { readOnlyHint?: boolean }; _meta?: { ui?: { resourceUri?: string } } };
  const tools = (await send(fake.client, 'tools/list', {}, views)).result?.tools as Listed[];
  const by = new Map(tools.map((tool) => [tool.name, tool]));
  assert(by.get('show_lessons')?._meta?.ui?.resourceUri === viewUri('lesson-list', views['lesson-list'] as string), 'show_lessons does not name its page');
  assert(by.get('show_lessons')?.annotations?.readOnlyHint === true, 'showing is not marked as reading');
  assert(!by.get('list_lessons')?._meta?.ui, 'list_lessons draws a page');
});

Deno.test('one lesson is shown with its cards, and only the person’s own', async () => {
  const fake = backend();
  const result = await call(fake.client, 'show_lesson', { lesson_id: coffee });
  assert(!result.isError, result.content[0].text);
  const view = result.structuredContent as { lesson: { id: string; cards: number; cover_url: string | null }; cards: Array<{ id: string; term: string }>; more: boolean };
  assert(view.lesson.id === coffee && view.lesson.cards === 2 && view.lesson.cover_url?.includes(picture), JSON.stringify(view.lesson));
  assert(view.cards.map((card) => card.id).sort().join() === [press, moka].sort().join() && view.more === false, JSON.stringify(view.cards));
  const model = said(result);
  assert(model.shown === true && model.cards === 2 && !('questions' in model) && !JSON.stringify(model).includes('French press'), JSON.stringify(model));
  const foreign = await call(fake.client, 'show_lesson', { lesson_id: theirs });
  assert(foreign.isError && /not accessible/.test(foreign.content[0].text), foreign.content[0].text);
  assert(fake.updates.length === 0 && fake.deletes.length === 0, 'showing changed something');
});

Deno.test('a lesson’s page is its own', async () => {
  const fake = backend();
  const views: MemqViews = { 'lesson-detail': '<!doctype html><title>lesson</title>' };
  type Listed = { name: string; annotations?: { readOnlyHint?: boolean }; _meta?: { ui?: { resourceUri?: string } } };
  const tools = (await send(fake.client, 'tools/list', {}, views)).result?.tools as Listed[];
  const by = new Map(tools.map((tool) => [tool.name, tool]));
  assert(by.get('show_lesson')?._meta?.ui?.resourceUri === viewUri('lesson-detail', views['lesson-detail'] as string), 'show_lesson does not name its page');
  assert(by.get('show_lesson')?.annotations?.readOnlyHint === true, 'showing is not marked as reading');
});

Deno.test('the list says whether it shows every lesson, so the view reads the same ones again', async () => {
  const fake = backend();
  const every = await call(fake.client, 'show_lessons', {});
  assert((every.structuredContent as { all: boolean }).all === true, 'all lessons are not marked as all');
  const some = await call(fake.client, 'show_lessons', { lesson_ids: [coffee] });
  assert((some.structuredContent as { all: boolean }).all === false, 'some lessons are marked as all');
});
