/**
 * Whose voice reads a lesson, and what language it is read in.
 *
 * The voice belongs to the lesson (`lessons.voice`): it is chosen when a
 * language lesson is made, which is when there are cards to hear it on, and it
 * can be changed in the lesson's settings. A lesson that has none is read in the
 * voice the person chose last (lib/cloudSpeech.ts).
 *
 * A play button does not know which lesson it is in, and should not have to be
 * told by every screen that draws one. So the screen that knows — the lesson's
 * page, a practice question — says it once, around what it draws, and the
 * buttons inside read it from here.
 */

import { createContext } from 'react';

import { supabase } from '@/lib/supabase';
import { speechVoice, type SpeechVoice } from '../supabase/functions/_shared/speech.ts';

export type SpeechScope = {
  /** The lesson's voice. Absent: the one chosen last. */
  voice?: SpeechVoice;
  /** The lesson's main language, for a card that does not name its own. */
  language?: string;
};

export const LessonSpeech = createContext<SpeechScope>({});

/** Who the four voices are. A choice is a person, not a slot: "Female 2" reads
 *  like a setting in a car, and nobody picks a voice by its number. The names
 *  are the same in every language even though the speaker behind them is not —
 *  Mia is whoever reads this language in the first woman's voice. */
export const VOICE_NAME: Record<SpeechVoice, string> = { f1: 'Mia', f2: 'Luna', m1: 'Leo', m2: 'Max' };
/** For a screen reader, which cannot hear the difference before choosing. */
export const VOICE_KIND: Record<SpeechVoice, string> = {
  f1: 'female voice', f2: 'female voice', m1: 'male voice', m2: 'male voice',
};

/** What a lesson row says its voice is, or undefined where it says nothing —
 *  including a database that has not had the column added yet. */
export function lessonVoiceOf(row: unknown): SpeechVoice | undefined {
  const stored = (row as { voice?: unknown } | null)?.voice;
  return typeof stored === 'string' && stored ? speechVoice(stored) : undefined;
}

/**
 * The voices of several lessons, for a round of practice that draws on more
 * than one. Asked for apart from the lessons themselves, and never an error:
 * practice must start whether or not this can be answered.
 */
export async function lessonVoices(lessonIds: string[]): Promise<Record<string, SpeechVoice>> {
  if (!lessonIds.length) return {};
  try {
    const { data, error } = await supabase.from('lessons').select('id, voice').in('id', lessonIds);
    if (error || !data) return {};
    const voices: Record<string, SpeechVoice> = {};
    for (const row of data as unknown[]) {
      const voice = lessonVoiceOf(row);
      const id = (row as { id?: unknown }).id;
      if (voice && typeof id === 'string') voices[id] = voice;
    }
    return voices;
  } catch {
    return {};
  }
}

/** Put a voice on a lesson. False when it could not be kept — the lesson is
 *  still there and still read aloud, in the voice chosen last. */
export async function saveLessonVoice(lessonId: string, voice: SpeechVoice): Promise<boolean> {
  try {
    const { error } = await supabase.from('lessons').update({ voice }).eq('id', lessonId);
    return !error;
  } catch {
    return false;
  }
}
