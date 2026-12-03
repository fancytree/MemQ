import { assert, backend, call, coffee, moka, press, said } from './fakeCards.ts';
import { allowance, type Allowance } from './fakeAllowance.ts';
import { FREE_SAVES_PER_MONTH, SAVE_FEATURE } from '../_shared/memqTools.ts';

// Free accounts get FREE_SAVES_PER_MONTH saves a month from AI apps; Pro has no
// limit. Reading, drafting and tidying are never counted.

const choice = { question_type: 'mcq', question_text: 'Which one?', options: ['Right', 'Wrong one', 'Wrong two', 'Wrong three', 'Wrong four'], correct_answer: 'Right' };
const recall = { question_type: 'fill_blank', question_text: 'Name it.', correct_answer: 'Right' };

function account(start: Partial<Allowance> = {}) {
  const fake = backend(allowance(start));
  for (const card of fake.cards) Object.assign(card, { explanation: null, language_data: null, content_revision: crypto.randomUUID() });
  return fake;
}
type Fake = ReturnType<typeof account>;
const revision = (fake: Fake, id: string) => fake.cards.find((card) => card.id === id)?.content_revision as string;
const save = (fake: Fake, definition: string, cardRevision = revision(fake, press)) =>
  call(fake.client, 'update_cards_with_practice', { lesson_id: coffee, cards: [{ card_id: press, card_revision: cardRevision, definition, questions: [choice, recall] }] });
const used = (n: number) => Array.from({ length: n }, () => ({ user_id: 'user-a', feature: SAVE_FEATURE, created_at: new Date().toISOString() }));

Deno.test('a free account saves five times a month, and the sixth saves nothing', async () => {
  const fake = account();
  for (let i = 1; i <= FREE_SAVES_PER_MONTH; i++) {
    const result = await save(fake, `Saved ${i}.`);
    assert(!result.isError, result.content[0].text);
  }
  assert(fake.saves.saves.length === FREE_SAVES_PER_MONTH && fake.saves.saves.every((row) => row.user_id === 'user-a' && row.feature === SAVE_FEATURE), JSON.stringify(fake.saves.saves));
  const calls = fake.rpcCalls.length;
  const refused = await save(fake, 'One too many.');
  assert(refused.isError && /5 free saves/.test(refused.content[0].text) && /MemQ Pro/.test(refused.content[0].text) && /come back on [A-Z][a-z]+ 1\./.test(refused.content[0].text), refused.content[0].text);
  assert(fake.rpcCalls.length === calls && fake.cards.find((card) => card.id === press)?.definition === `Saved ${FREE_SAVES_PER_MONTH}.`, 'the refused save changed the card');
});

Deno.test('saves from an earlier month are not counted', async () => {
  const fake = account({ saves: used(FREE_SAVES_PER_MONTH).map((row) => ({ ...row, created_at: '2000-01-31T23:59:59.000Z' })) });
  assert(!(await save(fake, 'A new month.')).isError, 'last month’s saves were counted');
});

Deno.test('Pro has no limit', async () => {
  const fake = account({ pro: true, saves: used(FREE_SAVES_PER_MONTH * 3) });
  const result = await save(fake, 'Pro saves.');
  assert(!result.isError, result.content[0].text);
});

Deno.test('reading, drafting and tidying are free even with no saves left', async () => {
  const fake = account({ saves: used(FREE_SAVES_PER_MONTH) });
  for (const [name, args] of [
    ['list_lessons', {}],
    ['list_cards', { lesson_id: coffee }],
    ['draft_card_edits', { lesson_id: coffee, cards: [{ card_id: press, term: 'Plunger pot', questions: [choice, recall] }] }],
    ['delete_cards', { card_ids: [moka], confirm: true }],
  ] as const) {
    const result = await call(fake.client, name, args);
    assert(!result.isError, `${name}: ${result.content[0].text}`);
  }
  assert(fake.saves.saves.length === FREE_SAVES_PER_MONTH, 'a free action was counted');
});

Deno.test('a save that saved nothing is not counted', async () => {
  const fake = account();
  const result = said(await save(fake, 'Too late.', crypto.randomUUID()));
  assert(result.cards_saved === 0, JSON.stringify(result));
  assert(fake.saves.saves.length === 0, 'a failed save used a free save');
});

Deno.test('when the count cannot be read, nothing is saved', async () => {
  const fake = account({ unreadable: true });
  const result = await save(fake, 'Unchecked.');
  assert(result.isError && /could not check/.test(result.content[0].text) && fake.rpcCalls.length === 0, result.content[0].text);
});
