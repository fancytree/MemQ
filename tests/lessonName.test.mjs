import assert from 'node:assert/strict';
import test from 'node:test';
import * as app from '../lib/lessonName.ts';
import * as server from '../supabase/functions/_shared/lessonName.ts';

const samples = [
  'German for ordering in a café',
  'A very long lesson name about the history of the Roman Empire and its fall',
  '中文的点餐用语，还有在餐厅里常用的各种句子和回答方式',
  'Biology: cell structure, energy and the parts of the cell',
  'Supercalifragilisticexpialidociousandthensomemoreletters',
];

test('the app and the server hold lesson names to the same length', () => {
  assert.equal(app.LESSON_NAME_MAX, server.LESSON_NAME_MAX);
  for (const name of samples) {
    assert.equal(app.lessonNameLength(name), server.lessonNameLength(name));
    assert.equal(app.clipLessonName(name), server.clipLessonName(name));
    assert.equal(app.typeLessonName(name, ''), server.typeLessonName(name, ''));
  }
});

test('a Chinese character counts as two letters', () => {
  assert.equal(app.lessonNameLength('Café'), 4);
  assert.equal(app.lessonNameLength('点餐'), 4);
});

test('a suggested name is cut at a word, and fits', () => {
  assert.equal(app.clipLessonName('German for ordering in a café'), 'German for ordering in a café');
  const cut = app.clipLessonName(samples[1]);
  assert.ok(app.lessonNameLength(cut) <= app.LESSON_NAME_MAX);
  assert.ok(samples[1].startsWith(cut) && samples[1][cut.length] === ' ', cut);
  const max = app.LESSON_NAME_MAX;
  const chinese = app.clipLessonName('点'.repeat(max));
  assert.equal(app.lessonNameLength(chinese), max);
  assert.equal(chinese.length, max / 2);
  // One long word has no word end to stop at, so it is cut where it reaches the limit.
  assert.equal(app.clipLessonName('w'.repeat(max + 20)).length, max);
});

test('typing stops at the limit, and a longer saved name can only get shorter', () => {
  const max = app.LESSON_NAME_MAX;
  const full = 'x'.repeat(max);
  assert.equal(app.typeLessonName(full + 'y', full), full);
  assert.equal(app.typeLessonName('点'.repeat(max / 2 + 1), '点'.repeat(max / 2)), '点'.repeat(max / 2));
  const old = 'y'.repeat(max + 20);
  assert.equal(app.typeLessonName(old.slice(0, 59), old), old.slice(0, 59));
  assert.equal(app.typeLessonName(old + 'z', old), old);
});

test('a description may say more, and is held the same way', () => {
  assert.equal(app.LESSON_DESCRIPTION_MAX, server.LESSON_DESCRIPTION_MAX);
  assert.ok(app.LESSON_DESCRIPTION_MAX > app.LESSON_NAME_MAX);
  const long = 'The parts of the cell that turn food into energy, how they work together, and what happens when one of them stops working properly.';
  const cut = app.clipLessonDescription(long);
  assert.equal(cut, server.clipLessonDescription(long));
  assert.ok(app.lessonNameLength(cut) <= app.LESSON_DESCRIPTION_MAX && long.startsWith(cut), cut);
  const max = app.LESSON_DESCRIPTION_MAX;
  assert.equal(app.clipLessonDescription('点'.repeat(max)).length, max / 2);
  assert.equal(app.typeLessonDescription('a'.repeat(max + 1), 'a'.repeat(max)), 'a'.repeat(max));
});

test('the prompt asks their AI to name and describe the cards, not to repeat the request', async () => {
  const { buildPrompt } = await import('../lib/cardImport.ts');
  const fresh = buildPrompt({ topic: 'I want to learn how to order food in Italian' });
  assert.match(fresh, /never copy my request or my question/);
  assert.match(fresh, /"name": a title[^\n]*At most 60 characters \(30 if/);
  assert.match(fresh, /"description": one sentence[^\n]*At most 240 characters \(120 if/);
  const adding = buildPrompt({ lesson: { name: 'Italian basics', terms: ['ciao'] } });
  assert.match(adding, /"name" is "Italian basics" and there is no "description"/);
  assert.doesNotMatch(adding, /never copy my request/);
});

test('the naming screen opens with their AI’s title, ahead of what was typed', async () => {
  const store = await import('../lib/createStore.ts');
  store.setPendingTerms([], 'knowledge', 'I want to learn how to order food in Italian', { name: 'Ordering food in Italian', description: 'Words and phrases for cafés and restaurants.' });
  assert.deepEqual(store.suggestedLesson(), { name: 'Ordering food in Italian', description: 'Words and phrases for cafés and restaurants.' });
  store.setPendingTerms([], 'knowledge', 'Photosynthesis');
  assert.equal(store.suggestedLesson().name, 'Photosynthesis');
  store.clearPendingTerms();
});
