/**
 * A card's word as a recording, fetched once and kept.
 *
 * lib/speech.ts asks here first. What comes back is a file on this phone to
 * play, or null — and null always means "say it with the phone's own voice",
 * which is what every card did before recordings existed. So nothing here may
 * throw, and nothing here is needed for a card to be heard.
 *
 * Where a recording is looked for, nearest first:
 *
 *   1. this phone's cache — played before, costs nothing and works offline;
 *   2. the `speech` bucket — somebody has met this word before, on any phone;
 *   3. the `speak` function — nobody has: it is recorded, then fetched as in 2.
 *
 * The name of a recording is the hash of its text (the shared speech.ts), so
 * steps 1 and 2 need nobody's help to know where to look.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';

import { publishableKey, storageUrl, supabase } from '@/lib/supabase';
import {
  AUTO_LANGUAGE, DEFAULT_VOICE, SPEECH_VOICES, speechLanguage, speechPath, speechText, speechVoice,
  type SpeechPace, type SpeechVoice,
} from '../supabase/functions/_shared/speech.ts';

export { shownVoice, SPEECH_VOICES } from '../supabase/functions/_shared/speech.ts';
export type { SpeechPace, SpeechVoice };

// ── whose voice

/* A lesson has its voice (lib/lessonVoice.ts). What is kept here is the one the
 * person chose last: it reads anything that is not in a lesson with a voice of
 * its own — a card being written, a lesson made before voices, one made by
 * chat or an import — and it is what the next new lesson starts on. On the
 * phone, like the other preferences about how a person practises: it is read
 * before the first word is said, and a word should not wait on the network to
 * find out who says it. */

const VOICE_KEY = 'memq.voice.v1';
let voice: SpeechVoice = DEFAULT_VOICE;
let voiceRead: Promise<void> | null = null;

function voiceReady(): Promise<void> {
  voiceRead ??= AsyncStorage.getItem(VOICE_KEY)
    .then((stored) => { voice = speechVoice(stored); })
    .catch(() => { /* a preference, not data: the default will do */ });
  return voiceRead;
}

export async function loadVoice(): Promise<SpeechVoice> {
  await voiceReady();
  return voice;
}

export function saveVoice(next: SpeechVoice): void {
  voice = next;
  voiceRead = Promise.resolve();
  void AsyncStorage.setItem(VOICE_KEY, next).catch(() => {});
}

// ── how many a language has

/* At most four are ever offered, and fewer where a language has fewer: one
 * woman and one man is two names to choose between, not four of which two are
 * the same person. Only the server knows, because only it has the service's
 * list. A language's answer does not change from one day to the next, so it is
 * asked once and kept. */

const CHOICES_KEY = 'memq.voice-choices.v1.';
const choices = new Map<string, Promise<SpeechVoice[]>>();

async function askChoices(language: string): Promise<SpeechVoice[]> {
  const everyone = [...SPEECH_VOICES];
  const valid = (list: unknown): SpeechVoice[] | null =>
    Array.isArray(list) ? SPEECH_VOICES.filter((item) => list.includes(item)) : null;
  try {
    const kept = valid(JSON.parse((await AsyncStorage.getItem(CHOICES_KEY + language)) ?? 'null'));
    if (kept) return kept;
  } catch { /* nothing kept, or not what was kept: ask */ }
  try {
    const { data, error } = await supabase.functions.invoke('speak', { body: { voices: language } });
    const told = error ? null : valid((data as { voices?: unknown } | null)?.voices);
    if (!told) return everyone;
    void AsyncStorage.setItem(CHOICES_KEY + language, JSON.stringify(told)).catch(() => {});
    return told;
  } catch {
    return everyone;
  }
}

/**
 * Which of the four voices can be offered for a language — never more than
 * four. All four when the language is not named, and when the question could
 * not be put (offline, speech not set up): the choice still falls back to
 * somebody when it is spoken, so offering too many is the safe mistake. Empty
 * when the service does not speak the language at all.
 */
export function voicesFor(languageCode: string | undefined): Promise<SpeechVoice[]> {
  const language = speechLanguage(languageCode) ?? AUTO_LANGUAGE;
  if (language === AUTO_LANGUAGE) return Promise.resolve([...SPEECH_VOICES]);
  let asked = choices.get(language);
  if (!asked) {
    asked = askChoices(language);
    choices.set(language, asked);
    // An answer that was only a fallback is not kept for the session.
    void asked.then((list) => { if (list.length === SPEECH_VOICES.length) choices.delete(language); });
  }
  return asked;
}

// ── the recordings

const BUCKET = 'speech';

/** Recordings are in the cache directory on purpose: the system may clear it
 *  when the phone is short of room, and everything in it can be had again. */
const folder = () => new Directory(Paths.cache, 'speech');
const fileFor = (path: string) => new File(folder(), path.replace(/\//g, '_'));

/** Not asked for again until this time. Set when the answer was about the
 *  service and not about the word — it is not set up, or it has had enough for
 *  now — so that a round of practice does not ask twenty times and be told the
 *  same thing. Until the app is next opened, at the longest. */
let restingUntil = 0;
const REST = { off: Number.POSITIVE_INFINITY, busy: 10 * 60_000, quota: 30 * 60_000 } as const;

/** Languages the service has no voice for. Learned by asking, once a session. */
const voiceless = new Set<string>();

/** One fetch a recording, however many buttons ask at once: a card on screen
 *  and the same card being warmed for the round are the same request. */
const fetching = new Map<string, Promise<string | null>>();

/** What the function said when it refused, read off the error's reply. */
async function refusalCode(error: unknown): Promise<string | null> {
  const context = (error as { context?: unknown } | null)?.context;
  if (!context || typeof (context as Response).json !== 'function') return null;
  // No such function: this build is talking to a project that has not had it
  // deployed. The same as it being switched off.
  if ((context as Response).status === 404) return 'speech_off';
  try {
    const reply = await (context as Response).clone().json() as { code?: unknown } | null;
    return typeof reply?.code === 'string' ? reply.code : null;
  } catch { return null; }
}

async function download(path: string, file: File, token: string): Promise<string | null> {
  try {
    const saved = await File.downloadFileAsync(`${storageUrl}/object/authenticated/${BUCKET}/${path}`, file, {
      headers: { Authorization: `Bearer ${token}`, apikey: publishableKey },
      idempotent: true,
    });
    return saved.uri;
  } catch {
    // Not there yet, or no network. Android can leave part of a file behind.
    try { if (file.exists) file.delete(); } catch { /* nothing was left */ }
    return null;
  }
}

async function fetchRecording(
  said: string, language: string, chosen: SpeechVoice, pace: SpeechPace, path: string, file: File,
): Promise<string | null> {
  // Not set up at all: there is nothing in the bucket either, and looking
  // would hold every word up by one failed request.
  if (restingUntil === REST.off) return null;

  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return null;

  folder().create({ intermediates: true, idempotent: true });

  const kept = await download(path, file, token);
  if (kept) return kept;

  if (Date.now() < restingUntil || voiceless.has(language)) return null;
  // No language is sent as none, not as `auto`: a function deployed before it
  // learned that word reads it as a language code and refuses it.
  const { error } = await supabase.functions.invoke('speak', {
    body: { text: said, language: language === AUTO_LANGUAGE ? '' : language, voice: chosen, pace },
  });
  if (error) {
    const code = await refusalCode(error);
    if (code === 'speech_off') restingUntil = REST.off;
    else if (code === 'speech_busy' || code === 'daily_budget') restingUntil = Date.now() + REST.busy;
    else if (code === 'quota') restingUntil = Date.now() + REST.quota;
    else if (code === 'no_voice') voiceless.add(language);
    return null;
  }
  return download(path, file, token);
}

/**
 * The recording of `text`, as a file to play, or null to use the phone's voice.
 *
 * A card that names no language, or names one that is not a language code, is
 * recorded by a voice that works the language out for itself: a guess, but the
 * phone's voice would be reading it in the phone's language, which is not one.
 */
export async function recordingFor(
  text: string, languageCode: string | undefined, pace: SpeechPace,
  /** The lesson's voice. Absent: the one chosen last. */
  inVoice?: SpeechVoice,
): Promise<string | null> {
  try {
    const said = speechText(text);
    if (!said) return null;
    await voiceReady();
    const chosen = inVoice ?? voice;
    const language = speechLanguage(languageCode) ?? AUTO_LANGUAGE;
    const path = speechPath(language, chosen, pace, said);
    const file = fileFor(path);
    if (file.exists) return file.uri;

    const already = fetching.get(path);
    if (already) return await already;
    const asked = fetchRecording(said, language, chosen, pace, path, file)
      .catch(() => null)
      .finally(() => { fetching.delete(path); });
    fetching.set(path, asked);
    return await asked;
  } catch {
    // A build without the file module: there are no recordings, only the voice.
    return null;
  }
}

/** A recording that would not play. Thrown away so the next asking fetches a
 *  fresh one instead of finding the same bad file. */
export function forgetRecording(uri: string): void {
  try { const file = new File(uri); if (file.exists) file.delete(); } catch { /* already gone */ }
}

/**
 * Have these ready before they are asked for.
 *
 * A round of practice says each card as it comes up, and the first hearing of a
 * word nobody has recorded takes a second or two — long enough that the phone's
 * voice would get there first. Asking for the round's words when it starts
 * means that by the time a card is on screen its recording usually is too.
 * Two at a time: this is behind someone practising, not instead of it.
 */
export function warmRecordings(words: { text?: string | null; languageCode?: string; voice?: SpeechVoice }[]): void {
  const seen = new Set<string>();
  const queue = words.filter((word) => {
    const key = `${word.voice ?? ''}\n${word.languageCode ?? ''}\n${word.text ?? ''}`;
    if (!word.text?.trim() || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const next = async (): Promise<void> => {
    for (let word = queue.shift(); word; word = queue.shift()) {
      await recordingFor(word.text!, word.languageCode, 'natural', word.voice);
    }
  };
  void next();
  void next();
}

/**
 * Cards that have just been written: have them ready to be heard.
 *
 * Every word on a page of new cards is one nobody has had recorded, and the
 * first press of a play button would have to wait two or three seconds for it —
 * long enough that the phone gave up and said the word itself about half the
 * time. Asked for as the cards arrive, the recordings are there by the time
 * someone has read the first card.
 *
 * The words first, all of them, and then the example sentences: a word is
 * what is pressed first, and nothing an example needs should hold one up.
 */
export function warmNewCards(cards: readonly { term?: string | null; language_data?: unknown }[]): void {
  const read = (card: { language_data?: unknown }) => {
    const data = card.language_data as { language_code?: unknown; example?: unknown } | null | undefined;
    return {
      code: typeof data?.language_code === 'string' ? data.language_code : undefined,
      example: typeof data?.example === 'string' ? data.example : undefined,
    };
  };
  warmRecordings([
    ...cards.map((card) => ({ text: card.term, languageCode: read(card).code })),
    ...cards.map((card) => ({ text: read(card).example, languageCode: read(card).code })),
  ]);
}
