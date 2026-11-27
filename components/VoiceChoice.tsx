/**
 * Choosing whose voice reads a lesson.
 *
 * Asked where a language lesson is made and again in its settings — the same
 * question, so the same thing draws it in both places.
 *
 * Up to four people, by name; never more. A language with one woman and one man
 * is offered two, because a third name could only be one of them again. A
 * language with one voice is offered nothing: there is no choice to make, so
 * this draws nothing, label included.
 *
 * Pressing a name says something in that voice, in this lesson's language. A
 * name means nothing until it is heard — and the same name is somebody else in
 * another language, so it has to be heard here.
 *
 * A lesson's settings ask it as a row of the settings list (components/MenuItem)
 * that opens its names in place, the way the app's settings page asks for a
 * daily goal: `label` is then that row, given the name now chosen, and
 * `collapsed` hides the names until the row is opened.
 */

import { Chip } from '@/components/ui/Chip';
import { FieldLabel } from '@/components/ui/Field';
import { shownVoice, voicesFor, type SpeechVoice } from '@/lib/cloudSpeech';
import { VOICE_KIND, VOICE_NAME } from '@/lib/lessonVoice';
import { useSpeech } from '@/lib/speech';
import { space } from '@/theme';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

export function VoiceChoice({ language, value, onChange, sample, label, collapsed = false, rowStyle, style }: {
  /** The lesson's main language (lib/languageCard.ts: mainLanguage). Absent
   *  where its cards do not say: all four are offered, in voices that work the
   *  language out. */
  language?: string;
  value: SpeechVoice;
  onChange: (voice: SpeechVoice) => void;
  /** One of the lesson's own cards, to hear a voice on. */
  sample?: { text: string; languageCode?: string };
  /** The heading, where the page draws its headings another way than a form
   *  does. It is drawn in here so that it goes when the choice does. */
  label?: ReactNode | ((chosen: string) => ReactNode);
  /** Only the label: the names stay hidden until it is opened. */
  collapsed?: boolean;
  rowStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
}) {
  const { speak } = useSpeech();
  // Not drawn until it is known how many there are: four names that become two
  // a moment later is a choice being taken away while someone is making it.
  const [offered, setOffered] = useState<SpeechVoice[] | null>(null);

  useEffect(() => {
    let current = true;
    setOffered(null);
    void voicesFor(language).then((list) => { if (current) setOffered(list); });
    return () => { current = false; };
  }, [language]);

  if (!offered || offered.length < 2) return null;
  const lit = shownVoice(value, offered);

  return (
    <View style={style}>
      {typeof label === 'function' ? label(lit ? VOICE_NAME[lit] : '') : label ?? <FieldLabel>Voice</FieldLabel>}
      {!collapsed && <View style={[styles.row, rowStyle]} accessibilityRole="radiogroup">
        {offered.map((option) => (
          <Chip key={option} label={VOICE_NAME[option]} selected={lit === option}
            accessibilityLabel={`${VOICE_NAME[option]}, ${VOICE_KIND[option]}`}
            accessibilityHint={sample ? 'Plays one of this lesson’s cards in this voice' : undefined}
            onPress={() => {
              onChange(option);
              if (sample?.text.trim()) void speak(sample.text, { languageCode: sample.languageCode ?? language, voice: option });
            }} />
        ))}
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
});
