/**
 * How long a lesson's name and description may be.
 *
 * The name is the lesson's title, drawn large at the top of its page and shown
 * there in full: 60 units is room for a real title ("German for ordering in a
 * café"), not a sentence. 40 was tried first and was too tight. The description
 * sits under it in body text and may say more: 240 units, about six lines.
 * A Chinese, Japanese or Korean character, or any full-width one, is about twice
 * as wide as a Latin letter and counts as two, so a name is about 60 letters or
 * 30 characters, and a description about 240 letters or 120 characters.
 *
 * The server keeps the same file (supabase/functions/_shared/lessonName.ts) for
 * the names the chat's AI suggests; tests/lessonName.test.mjs keeps them equal.
 * Names and descriptions saved before these limits can be longer. They are not
 * cut in the database; the places that show them cap their lines instead,
 * except the lesson's own page, which shows its title whole.
 */

export const LESSON_NAME_MAX = 60;
export const LESSON_DESCRIPTION_MAX = 240;

const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}　-〿＀-￯]/u;

const width = (char: string): number => (WIDE.test(char) ? 2 : 1);

export function lessonNameLength(text: string): number {
  let length = 0;
  for (const char of text) length += width(char);
  return length;
}

/** The longest start of `text` that is no longer than `max`. */
function head(text: string, max: number): string {
  let length = 0;
  let out = '';
  for (const char of text) {
    if (length + width(char) > max) break;
    length += width(char);
    out += char;
  }
  return out;
}

/** Text someone else wrote, made to fit: at a whole word when one is close. */
function clip(text: string, max: number): string {
  const whole = text.replace(/\s+/g, ' ').trim();
  if (lessonNameLength(whole) <= max) return whole;
  const cut = head(whole, max);
  const atWord = whole[cut.length] === ' ' ? cut : cut.replace(/\s+\S*$/, '');
  return (atWord.length >= cut.length / 2 ? atWord : cut).replace(/[\s.,;:!?。，、；：！？]+$/, '').trim();
}

/** What a box holds after a keystroke or a paste, held to `max`. */
function keep(next: string, before: string, max: number): string {
  const length = lessonNameLength(next);
  if (length <= max || length <= lessonNameLength(before)) return next;
  return head(next, Math.max(max, lessonNameLength(before)));
}

/**
 * A name someone else wrote (the AI, a file, a pasted request), made to fit. It
 * ends at a whole word when one is close enough to the limit, so a suggestion is
 * not handed over with half a word on the end.
 */
export const clipLessonName = (text: string): string => clip(text, LESSON_NAME_MAX);

/** The same for a description. */
export const clipLessonDescription = (text: string): string => clip(text, LESSON_DESCRIPTION_MAX);

/**
 * What a name box holds after a keystroke or a paste: typing stops at the limit,
 * the way a box with a maximum length does. A longer name saved before the limit
 * is left alone until it is edited, and can then only get shorter.
 */
export const typeLessonName = (next: string, before: string): string => keep(next, before, LESSON_NAME_MAX);

/** The same for a description box. */
export const typeLessonDescription = (next: string, before: string): string => keep(next, before, LESSON_DESCRIPTION_MAX);
