/**
 * A word said by a recorded voice rather than the phone's own.
 *
 * The phone can say anything, in the voice it ships with, and outside English
 * that voice is the thing people hear as "wrong". So a card's word is spoken
 * once by a neural voice (Azure Speech), kept in the `speech` bucket, and played
 * from there for everyone who meets the same word afterwards.
 *
 * This file is the part both sides have to agree on — the app, which looks for
 * the recording before asking for one, and the function, which makes it — and
 * the part that can be tested with nothing but values: what counts as a
 * language, where a recording lives, which voice says it, and what is sent.
 */

/** A word, a phrase, or an example sentence. Anything longer is not a card, and
 *  is said by the phone as before: recordings are paid for by the character. */
export const SPEECH_MAX_CHARS = 300;

/** Normal, and slow enough to hear a word come apart. Slow is its own recording:
 *  a voice asked to speak slowly still sounds like a person, and one that is
 *  stretched afterwards does not. */
export type SpeechPace = 'natural' | 'slow';
export const SPEECH_PACES: SpeechPace[] = ['natural', 'slow'];

/** Whose voice. A person picks one of four in settings, and what they pick is
 *  a kind of voice rather than a voice: every language has its own speakers,
 *  so "the second woman" is somebody different in German and in Italian. Where
 *  a language has fewer than two of each, the choice falls back (listedVoice). */
export type SpeechVoice = 'f1' | 'f2' | 'm1' | 'm2';
export const SPEECH_VOICES: SpeechVoice[] = ['f1', 'f2', 'm1', 'm2'];
export const DEFAULT_VOICE: SpeechVoice = 'f1';

/** A stored or sent choice, as one of the four. Anything else is the default. */
export function speechVoice(value: unknown): SpeechVoice {
  return SPEECH_VOICES.find((voice) => voice === value) ?? DEFAULT_VOICE;
}

/** A card that does not say what language it is in. The voice works it out. */
export const AUTO_LANGUAGE = 'auto';

/**
 * The language a card names, in one spelling, or `auto` when it names none.
 * Null is for something that is not a language code at all — it goes in a file
 * path and an XML attribute, so it is letters, digits and hyphens or it is
 * refused.
 */
export function speechLanguage(code: string | null | undefined): string | null {
  const raw = (code ?? '').trim().replace(/_/g, '-').toLowerCase();
  // Its own name counts as well as its absence: the app says `auto` to the
  // function for a card that names no language, and was told that was not a
  // language — so exactly the cards this was written for went unrecorded.
  if (!raw || raw === AUTO_LANGUAGE) return AUTO_LANGUAGE;
  return /^[a-z]{2,3}(-[a-z0-9]{2,8}){0,2}$/.test(raw) ? raw : null;
}

/** What is said, as both sides spell it. Null when there is nothing to say or
 *  too much. */
export function speechText(text: string | null | undefined): string | null {
  const said = (text ?? '').trim();
  return said && said.length <= SPEECH_MAX_CHARS ? said : null;
}

/** Where a recording lives in the bucket. The name is the text's own hash, so
 *  the app can look for it without asking anyone, and knowing a path tells
 *  nobody anything they could not already say out loud. `v1` is the set of
 *  voices: change VOICES in a way that matters and this moves with it.
 *
 *  Filed by the choice (`f2`), not by who answered it (`Amala`): the app knows
 *  the first without asking and could only learn the second from the service. */
export function speechPath(language: string, voice: SpeechVoice, pace: SpeechPace, text: string): string {
  return `v1/${language}/${voice}/${pace}/${sha256Hex(text)}.mp3`;
}

// ── which voice

/** Who speaks each locale: women and men, the first of each being the default
 *  for that choice. Chosen by ear where there is a choice, rather than by the
 *  order of the service's list — which starts, for several languages, with a
 *  child. Keys are as speechLanguage spells them; a name is the middle of the
 *  service's own (`Katja` is `de-DE-KatjaNeural`).
 *
 *  A locale with one name under a heading is not a claim that the service has
 *  only one: a second is looked for in its list. */
type Cast = { f: string[]; m: string[] };
export const VOICES: Record<string, Cast> = {
  'ar-sa': { f: ['Zariyah'], m: ['Hamed'] },
  'cs-cz': { f: ['Vlasta'], m: ['Antonin'] },
  'da-dk': { f: ['Christel'], m: ['Jeppe'] },
  'de-de': { f: ['Katja', 'Amala'], m: ['Conrad', 'Killian'] },
  'el-gr': { f: ['Athina'], m: ['Nestoras'] },
  'en-au': { f: ['Natasha', 'Annette'], m: ['William', 'Darren'] },
  'en-gb': { f: ['Sonia', 'Libby'], m: ['Ryan', 'Thomas'] },
  'en-us': { f: ['Jenny', 'Aria'], m: ['Guy', 'Davis'] },
  'es-es': { f: ['Elvira', 'Abril'], m: ['Alvaro', 'Arnau'] },
  'es-mx': { f: ['Dalia', 'Beatriz'], m: ['Jorge', 'Cecilio'] },
  'fi-fi': { f: ['Noora', 'Selma'], m: ['Harri'] },
  'fr-ca': { f: ['Sylvie'], m: ['Jean', 'Antoine'] },
  'fr-fr': { f: ['Denise', 'Brigitte'], m: ['Henri', 'Alain'] },
  'he-il': { f: ['Hila'], m: ['Avri'] },
  'hi-in': { f: ['Swara'], m: ['Madhur'] },
  'hu-hu': { f: ['Noemi'], m: ['Tamas'] },
  'id-id': { f: ['Gadis'], m: ['Ardi'] },
  'it-it': { f: ['Elsa', 'Isabella'], m: ['Diego', 'Benigno'] },
  'ja-jp': { f: ['Nanami', 'Aoi'], m: ['Keita', 'Daichi'] },
  'ko-kr': { f: ['SunHi', 'JiMin'], m: ['InJoon', 'BongJin'] },
  'nb-no': { f: ['Pernille', 'Iselin'], m: ['Finn'] },
  'nl-nl': { f: ['Fenna', 'Colette'], m: ['Maarten'] },
  'pl-pl': { f: ['Zofia', 'Agnieszka'], m: ['Marek'] },
  'pt-br': { f: ['Francisca', 'Brenda'], m: ['Antonio', 'Donato'] },
  'pt-pt': { f: ['Raquel', 'Fernanda'], m: ['Duarte'] },
  'ro-ro': { f: ['Alina'], m: ['Emil'] },
  'ru-ru': { f: ['Svetlana', 'Dariya'], m: ['Dmitry'] },
  'sv-se': { f: ['Sofie', 'Hillevi'], m: ['Mattias'] },
  'th-th': { f: ['Premwadee', 'Achara'], m: ['Niwat'] },
  'tr-tr': { f: ['Emel'], m: ['Ahmet'] },
  'uk-ua': { f: ['Polina'], m: ['Ostap'] },
  'vi-vn': { f: ['HoaiMy'], m: ['NamMinh'] },
  'zh-cn': { f: ['Xiaoxiao', 'Xiaoyi'], m: ['Yunxi', 'Yunjian'] },
  'zh-hk': { f: ['HiuMaan', 'HiuGaai'], m: ['WanLung'] },
  'zh-tw': { f: ['HsiaoChen', 'HsiaoYu'], m: ['YunJhe'] },
};

/** Which country's voice a bare language means. Where a language is missing
 *  here, `xx` is tried as `xx-XX` and then against the service's own list. */
const HOME: Record<string, string> = {
  ar: 'ar-sa', cs: 'cs-cz', da: 'da-dk', el: 'el-gr', en: 'en-us', he: 'he-il', hi: 'hi-in', ja: 'ja-jp',
  ko: 'ko-kr', nb: 'nb-no', no: 'nb-no', pt: 'pt-br', sv: 'sv-se', uk: 'uk-ua', vi: 'vi-vn', zh: 'zh-cn',
  'zh-hans': 'zh-cn', 'zh-hant': 'zh-tw',
};

/** They say whatever they are given in whatever language that is. For the card
 *  that names none. Guessing from one word is not reliable — but the
 *  alternative is the phone's own language reading an Italian word, which is
 *  reliably wrong. */
export const AUTO_VOICES: Record<SpeechVoice, string> = {
  f1: 'en-US-AvaMultilingualNeural',
  f2: 'en-US-EmmaMultilingualNeural',
  m1: 'en-US-AndrewMultilingualNeural',
  m2: 'en-US-BrianMultilingualNeural',
};

/** One entry of the service's voice list, as far as this needs it. */
export type ListedVoice = { ShortName?: string; Locale?: string; Gender?: string; VoiceType?: string; Status?: string };

export type ChosenVoice = { voice: string; locale: string | null };

/** `de-de` as the service writes it: `de-DE`. */
function localeCase(language: string): string {
  const [first, ...rest] = language.split('-');
  return [first, ...rest.map((part) => (part.length === 4 ? part[0].toUpperCase() + part.slice(1) : part.toUpperCase()))].join('-');
}

const fullName = (key: string, name: string) => `${localeCase(key)}-${name}Neural`;
const wanted = (voice: SpeechVoice) => ({ gender: voice[0] as 'f' | 'm', index: voice[1] === '2' ? 1 : 0 });

/** The table's entry for a language: the locale's own, or a bare language's
 *  home. A locale the table lacks is not quietly given its neighbour's —
 *  `es-ar` is not Spain — so that question can go to the service's list. */
function tableKey(language: string): string | null {
  const keys = language.includes('-') ? [language, HOME[language]] : [HOME[language], `${language}-${language}`];
  return keys.find((key) => key && VOICES[key]) ?? null;
}

/**
 * The voice for a choice, without asking the service anything — or null when
 * the table cannot answer exactly: it lacks the locale, or it names no second
 * man for it. Null is not "there is none"; it is "ask the list".
 */
export function tableVoice(language: string, voice: SpeechVoice): ChosenVoice | null {
  if (language === AUTO_LANGUAGE) return { voice: AUTO_VOICES[voice], locale: null };
  const key = tableKey(language);
  const { gender, index } = wanted(voice);
  const name = key ? VOICES[key][gender][index] : undefined;
  return key && name ? { voice: fullName(key, name), locale: localeCase(key) } : null;
}

/** The nearest thing the table has, for when the list could not be read: the
 *  first voice of the same kind, in the locale or the language's home. */
export function nearestTableVoice(language: string, voice: SpeechVoice): ChosenVoice | null {
  if (language === AUTO_LANGUAGE) return { voice: AUTO_VOICES[wanted(voice).gender === 'f' ? 'f1' : 'm1'], locale: null };
  const key = tableKey(language) ?? tableKey(language.split('-')[0]);
  if (!key) return null;
  const cast = VOICES[key];
  const { gender, index } = wanted(voice);
  const name = cast[gender][index] ?? cast[gender][0] ?? cast.f[0] ?? cast.m[0];
  return name ? { voice: fullName(key, name), locale: localeCase(key) } : null;
}

type Usable = ListedVoice & { ShortName: string; Locale: string };

/** A voice this may use from the service's list: an ordinary neural one that is
 *  out of preview. The `:…HD` voices are a dearer product. */
function usable(voice: ListedVoice): voice is Usable {
  const name = voice.ShortName ?? '';
  return Boolean(name && voice.Locale)
    && voice.VoiceType === 'Neural'
    && (voice.Status ?? 'GA') === 'GA'
    && !name.includes(':') && !/HD/.test(name);
}

const multilingual = (voice: Usable) => /Multilingual/i.test(voice.ShortName);

/** The voices of a language in the service's list: the locale asked for, a bare
 *  language's home, then any locale of that language. For no language at all,
 *  the ones that work it out for themselves. */
function speakersOf(language: string, voices: ListedVoice[], refused: string[] = []): { pool: Usable[]; locale: string | null } {
  const all = voices.filter(usable).filter((item) => !refused.includes(item.ShortName));
  if (language === AUTO_LANGUAGE) {
    return { pool: all.filter((item) => multilingual(item) && item.Locale === 'en-US'), locale: null };
  }
  const own = all.filter((item) => !multilingual(item));
  const base = language.split('-')[0];
  const locales = [language, tableKey(language), tableKey(base)];
  const locale = locales.find((key) => key && own.some((item) => item.Locale.toLowerCase() === key))
    ?? own.find((item) => item.Locale.toLowerCase().split('-')[0] === base)?.Locale.toLowerCase()
    ?? null;
  return { pool: locale ? own.filter((item) => item.Locale.toLowerCase() === locale) : [], locale };
}

/** One kind of voice from a pool, in the order a choice is answered in: the
 *  table's names first, then the rest by name. */
function ofKind(pool: Usable[], which: 'f' | 'm', locale: string | null): Usable[] {
  const first = locale === null
    ? (which === 'f' ? [AUTO_VOICES.f1, AUTO_VOICES.f2] : [AUTO_VOICES.m1, AUTO_VOICES.m2])
    : (VOICES[locale]?.[which] ?? []).map((name) => fullName(locale, name));
  const rank = (item: Usable) => { const at = first.indexOf(item.ShortName); return at < 0 ? first.length : at; };
  return pool
    .filter((item) => (item.Gender ?? '').toLowerCase() === (which === 'f' ? 'female' : 'male'))
    .sort((x, y) => rank(x) - rank(y) || x.ShortName.localeCompare(y.ShortName));
}

/**
 * The same question put to the service's own list, which always has an answer
 * if it speaks the language at all:
 *
 *   which locale — the one asked for, a bare language's home, then any locale
 *   of that language;
 *   who — the table's names for that kind of voice first, in its order, then
 *   the rest by name, so that the same choice keeps meaning the same person;
 *   and if there is no second, the first; and if no such kind, the other kind.
 *
 * `refused` are voices the service has just turned down. Null when it speaks no
 * such language.
 */
export function listedVoice(language: string, voice: SpeechVoice, voices: ListedVoice[], refused: string[] = []): ChosenVoice | null {
  const { pool, locale } = speakersOf(language, voices, refused);
  if (language !== AUTO_LANGUAGE && !locale) return null;
  const { gender, index } = wanted(voice);
  const same = ofKind(pool, gender, locale);
  const picked = same[index] ?? same[0] ?? ofKind(pool, gender === 'f' ? 'm' : 'f', locale)[0] ?? pool[0];
  return picked ? { voice: picked.ShortName, locale: language === AUTO_LANGUAGE ? null : picked.Locale } : null;
}

/**
 * Which of the four a person can be offered for a language: only the ones that
 * are somebody. Never more than four — two women and two men, however many the
 * service has — and fewer where the language has fewer, so that nobody is shown
 * "Luna" beside "Mia" and hears the same woman twice.
 *
 * `voices` is the service's list, or null when it could not be read; then the
 * table answers as far as it knows, and a language it does not know is offered
 * all four rather than none — the choice still falls back when it is spoken.
 * An empty answer means the service does not speak the language at all.
 */
export function voiceChoices(language: string, voices: ListedVoice[] | null): SpeechVoice[] {
  if (language === AUTO_LANGUAGE) return [...SPEECH_VOICES];
  let women: number;
  let men: number;
  if (voices) {
    const { pool, locale } = speakersOf(language, voices);
    women = ofKind(pool, 'f', locale).length;
    men = ofKind(pool, 'm', locale).length;
  } else {
    const key = tableKey(language) ?? tableKey(language.split('-')[0]);
    if (!key) return [...SPEECH_VOICES];
    women = VOICES[key].f.length;
    men = VOICES[key].m.length;
  }
  return SPEECH_VOICES.filter((voice) => {
    const { gender, index } = wanted(voice);
    return (gender === 'f' ? women : men) > index;
  });
}

/** A choice as it is shown among the ones a language offers: itself, or — in a
 *  language that has no such voice — whoever answers for it. The same fallback
 *  listedVoice makes, so that the name lit is the voice heard. Undefined when
 *  nothing is offered. */
export function shownVoice(stored: SpeechVoice, offered: readonly SpeechVoice[]): SpeechVoice | undefined {
  if (offered.includes(stored)) return stored;
  return offered.find((voice) => voice[0] === stored[0]) ?? offered[0];
}

// ── what is sent

const xml = (value: string) => value
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** How much slower "slow" is. A neural voice at 55% is someone saying a word
 *  carefully; much below that it starts to drag its vowels. */
export const SLOW_RATE = '-45%';

/** The request body. The text is escaped: it is a learner's card, and it is
 *  never markup, whatever it contains. */
export function speechSsml(text: string, chosen: ChosenVoice, pace: SpeechPace): string {
  const said = xml(text);
  const body = pace === 'slow' ? `<prosody rate="${SLOW_RATE}">${said}</prosody>` : said;
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${xml(chosen.locale ?? 'en-US')}">`
    + `<voice name="${xml(chosen.voice)}">${body}</voice></speak>`;
}

// ── the name of a recording

/* SHA-256, written out. The app has to name a recording before it can look for
 * it, the phone's JavaScript engine has no crypto.subtle, and adding a native
 * module for one hash would mean a new build of the app for something forty
 * lines can do. Being the same code on both sides is also what guarantees they
 * agree. Checked against the platform's own in the tests. */

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** UTF-8, by hand for the same reason: not every engine this runs on has had a
 *  TextEncoder. A lone surrogate becomes U+FFFD, as TextEncoder makes it. */
function utf8(text: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) { code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00); i++; }
      else code = 0xfffd;
    } else if (code >= 0xdc00 && code <= 0xdfff) code = 0xfffd;

    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    else bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
  }
  return bytes;
}

export function sha256Hex(text: string): string {
  const bytes = utf8(text);
  const bits = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  // The length, as 64 bits. Nothing here is within reach of the top 32.
  bytes.push(0, 0, 0, 0, (bits >>> 24) & 255, (bits >>> 16) & 255, (bits >>> 8) & 255, bits & 255);

  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      const at = offset + i * 4;
      w[i] = (bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3];
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const t1 = (hh + s1 + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  return Array.from(h, (word) => word.toString(16).padStart(8, '0')).join('');
}
