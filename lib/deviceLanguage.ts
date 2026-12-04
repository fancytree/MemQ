/**
 * The language this phone is set to, as a tag (`en-US`, `zh-Hans-CN`).
 *
 * Sent along when cards are made, for one case: the request is written in the
 * language being learned, so it says nothing about what the learner can read,
 * and the cards would otherwise be explained in the language they are trying
 * to learn (supabase/functions/_shared/vocabPrompt.ts).
 *
 * The app is in English whatever the phone is set to, so the question is not
 * "what language is the app showing" — on iOS that answer is always English
 * here, and it is what the locale APIs report. It is "what does this person
 * read", and that is the first of the languages they listed in Settings.
 */

import { I18nManager, Platform, Settings } from 'react-native';

const tag = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const cleaned = value.trim().replace(/_/g, '-');
  return /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$/.test(cleaned) ? cleaned : undefined;
};

export function deviceLanguage(): string | undefined {
  try {
    if (Platform.OS === 'ios') {
      // The person's own list, in their order — not narrowed to what the app
      // happens to be translated into.
      const preferred: unknown = Settings.get('AppleLanguages');
      const first = Array.isArray(preferred) ? tag(preferred[0]) : undefined;
      if (first) return first;
    }
  } catch { /* no such setting on this platform or build */ }
  try {
    const identifier = tag(I18nManager.getConstants().localeIdentifier);
    if (identifier) return identifier;
  } catch { /* older runtime */ }
  try {
    return tag(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    return undefined;
  }
}
