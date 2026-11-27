-- Whose voice reads a lesson's cards.
--
-- One of four choices (functions/_shared/speech.ts): f1, f2, m1, m2 — the first
-- and second woman, the first and second man, of whatever language the lesson
-- is in. It is a kind of voice and not a voice: the same choice is somebody
-- different in German and in Italian, and a language with one man gives him for
-- both. The app shows them as names (Mia, Luna, Leo, Max).
--
-- On the lesson rather than on the phone or the account: it is chosen when a
-- language lesson is made, which is when the language is known and a card can
-- be played to choose by — and a person may well want one voice for German and
-- another for Italian.
--
-- Null is "not chosen": the app reads it as the voice the person last picked,
-- and failing that the first. So every lesson made before this, every lesson
-- made by chat, import or a connected app, and every knowledge lesson, needs no
-- backfill.

alter table public.lessons
  add column if not exists voice text
  constraint lessons_voice_is_a_choice check (voice is null or voice in ('f1', 'f2', 'm1', 'm2'));

comment on column public.lessons.voice is
  'Which of four voices reads this lesson''s cards: f1, f2, m1, m2. Null = not chosen.';
