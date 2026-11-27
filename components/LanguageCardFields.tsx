import { LanguageCardData, inferLanguageKind, normalizeLanguageData, type LanguageKind } from '@/lib/languageCard';
import { dialog } from '@/lib/dialog';
import { space, radius, fonts, colors, type } from '@/theme';
import { SpeakingGlyph } from '@/components/SpeakingPulse';
import { Field } from '@/components/ui/Field';
import { LessonSpeech } from '@/lib/lessonVoice';
import { useSpeech } from '@/lib/speech';
import React, { useContext, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

const textFields: Array<{ key: keyof LanguageCardData; label: string; hint: string; multiline?: boolean }> = [
  { key: 'language_code', label: 'Pronunciation language', hint: 'e.g. en-US, es-ES, zh-CN' },
  { key: 'pronunciation', label: 'Pronunciation guide', hint: 'IPA, pinyin, or another reading guide' },
  { key: 'part_of_speech', label: 'Part of speech', hint: 'e.g. noun, verb, phrase' },
  { key: 'forms', label: 'Forms', hint: 'e.g. plural, conjugation, or gender' },
  { key: 'example', label: 'Example sentence', hint: 'A natural sentence using this term', multiline: true },
];

/** What the card teaches. Practice asks a word to be spelled and heard, a phrase to
 *  be used, a grammar pattern to be applied — so it needs to know which this is. */
const kinds: Array<{ key: LanguageKind; label: string }> = [
  { key: 'word', label: 'Word' },
  { key: 'phrase', label: 'Phrase' },
  { key: 'grammar', label: 'Grammar' },
];

const listFields: Array<{ key: 'synonyms' | 'antonyms' | 'collocations'; label: string; hint: string }> = [
  { key: 'synonyms', label: 'Synonyms', hint: 'Separate with commas' },
  { key: 'antonyms', label: 'Antonyms', hint: 'Separate with commas' },
  { key: 'collocations', label: 'Common combinations', hint: 'Separate with commas' },
];

export function LanguageCardEditor({
  value,
  onChange,
  term,
}: {
  value: LanguageCardData;
  onChange: (value: LanguageCardData) => void;
  term: string;
}) {
  const update = (key: keyof LanguageCardData, text: string) =>
    onChange(normalizeLanguageData({ ...value, [key]: text }));

  return (
    <View style={styles.editor}>
      <Text style={styles.sectionTitle}>Language details</Text>
      <Text style={styles.hint}>Add what is useful for this word, phrase, or grammar pattern.</Text>
      <View style={styles.inputGroup}>
        <Text style={styles.label}>Card type</Text>
        <View accessibilityRole="radiogroup" style={styles.kindRow}>
          {kinds.map((kind) => {
            // Until someone chooses, the card is read for what it looks like.
            const chosen = (value.kind ?? inferLanguageKind(term, value)) === kind.key;
            return (
              <Pressable key={kind.key} accessibilityRole="radio" accessibilityState={{ checked: chosen }}
                onPress={() => onChange(normalizeLanguageData({ ...value, kind: kind.key }))}
                style={[styles.kind, chosen && styles.kindChosen]}>
                <Text style={[styles.kindText, chosen && styles.kindTextChosen]}>{kind.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      {textFields.map((field) => (
        <Field key={field.key} label={field.label} placeholder={field.hint}
          value={String(value[field.key] || '')}
          onChangeText={(text) => update(field.key, text)}
          multiline={field.multiline} />
      ))}
      {!!term.trim() && (
        <PlayButton text={term} languageCode={value.language_code} label="Play pronunciation" />
      )}
      {listFields.map((field) => (
        <LanguageListInput key={field.key}
          value={value[field.key] || []}
          onChange={(text) => update(field.key, text)}
          placeholder={field.hint}
          label={field.label}
        />
      ))}
    </View>
  );
}

function LanguageListInput({ value, onChange, placeholder, label }: {
  value: string[];
  onChange: (text: string) => void;
  placeholder: string;
  label: string;
}) {
  const [draft, setDraft] = useState(value.join(', '));
  const [focused, setFocused] = useState(false);
  const joined = value.join(', ');
  useEffect(() => {
    if (!focused) setDraft(joined);
  }, [focused, joined]);
  return (
    <Field
      label={label}
      value={draft}
      onChangeText={(text) => { setDraft(text); onChange(text); }}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      placeholder={placeholder}
    />
  );
}

export function PlayButton({ text, languageCode, label, iconOnly = false, iconSize = 18, centred = false, autoPlay = false, caption, small = false }: {
  text: string;
  languageCode?: string;
  label: string;
  /** What is written beside the glyph instead of "Listen": how the word is
   *  said. The sound and its spelling are one thing, so in a list of cards they
   *  are one row rather than a button and, some way below it, a labelled line. */
  caption?: string;
  /** An icon-only button drawn smaller, for a row of text it sits at the end
   *  of. It is as easy to hit as the full one: the room around it still counts. */
  small?: boolean;
  iconOnly?: boolean;
  iconSize?: number;
  /** Say it once, as soon as it is on screen. A card with a voice is a card that
   *  is meant to be heard: waiting to be asked makes hearing it the exception
   *  rather than the point. The button stays, for hearing it again. Said once per
   *  word — coming back to the same card does not say it twice. */
  autoPlay?: boolean;
  /** Stand it in the middle of what it is under, rather than at the start of a
   *  row. It used to carry the "why can't I hear it" note as well; that note now
   *  points at the volume keys on the edge of the screen, so the button only has
   *  to say where it sits. */
  centred?: boolean;
}) {
  const { speak, speaking, unavailable } = useSpeech();
  // The lesson this button is drawn in says whose voice, and what language a
  // card is in when the card does not say (lib/lessonVoice.ts). Outside a
  // lesson there is neither, and the voice is the one chosen last.
  const lesson = useContext(LessonSpeech);
  const said = useRef<string | null>(null);
  const how = { languageCode: languageCode || lesson.language, voice: lesson.voice };
  useEffect(() => {
    if (unavailable) dialog('Speech unavailable', 'Install a new iOS development build to enable pronunciation.');
  }, [unavailable]);

  useEffect(() => {
    if (!autoPlay || unavailable || !text || said.current === text) return;
    said.current = text;
    void speak(text, how);
    // `speak` is new on every render; the word is what decides.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlay, text, languageCode, unavailable]);

  const button = (
    <Pressable
      onPress={(event) => { event.stopPropagation(); void speak(text, how); }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy: speaking }}
      hitSlop={iconOnly ? (small ? 6 : 0) : 8}
      style={iconOnly
        ? [styles.playIconButton, iconSize > 18 && styles.playIconButtonLarge, small && styles.playIconButtonSmall]
        : [styles.playButton, centred && styles.playButtonCentred, !!caption && styles.playButtonCaptioned]}
    >
      <SpeakingGlyph size={iconOnly ? iconSize : 16} color={colors.sub} active={speaking} />
      {!iconOnly && <Text style={caption ? styles.playCaption : styles.playText}>{caption || 'Listen'}</Text>}
    </Pressable>
  );
  return button;
}

/**
 * How a card's word is said: the button that says it, with its reading written
 * beside the speaker. For a card among others, where it sits directly under the
 * word — the reading belongs to the word, and under the usage note it read as
 * a fact about the note.
 */
export function TermSound({ term, data }: { term: string; data?: LanguageCardData | null }) {
  if (!term.trim()) return null;
  return (
    <View style={styles.termSound}>
      <PlayButton text={term} languageCode={data?.language_code} label={`Play ${term}`}
        caption={data?.pronunciation || undefined} />
    </View>
  );
}

export function LanguageCardDetails({ data, term, showTermPlay = true, variant = 'detail' }: {
  data: LanguageCardData;
  term?: string;
  showTermPlay?: boolean;
  /** `detail` is a card being read on its own page; `practice` is the same content
   *  inside a question card, where it shares the room with the question. It was
   *  called `flashcard`, which named one question type rather than the place.
   *  `list` is a card among others, being looked over before it is kept: the same
   *  facts set close, because eight of them are on the page and a card that
   *  takes a screen to itself cannot be compared with the next. */
  variant?: 'detail' | 'practice' | 'list';
}) {
  const practice = variant === 'practice';
  const list = variant === 'list';
  // In a list, how the word is said is on the button that says it, and that
  // button is under the word itself (TermSound) rather than down here.
  const rows: Array<[string, string]> = [
    ['Pronunciation', list ? '' : data.pronunciation || ''],
    ['Part of speech', data.part_of_speech || ''],
    ['Forms', data.forms || ''],
    ['Synonyms', data.synonyms?.join(', ') || ''],
    ['Antonyms', data.antonyms?.join(', ') || ''],
    ['Common combinations', data.collocations?.join(', ') || ''],
  ];
  const labelStyle = [styles.detailLabel, practice && styles.practiceDetailLabel, list && styles.listLabel];
  const textStyle = [styles.detailText, practice && styles.practiceDetailText, list && styles.listText];
  return (
    <View style={[styles.details, practice && styles.practiceDetails, list && styles.listDetails]}>
      {showTermPlay && !list && !!term && (
        <PlayButton text={term} languageCode={data.language_code} label={`Play ${term}`} />
      )}
      {rows.filter(([, value]) => !!value).map(([label, value]) => (
        <View key={label} style={[styles.detailRow, practice && styles.practiceDetailRow, list && styles.listRow]}>
          <Text style={labelStyle}>{label}</Text>
          <Text style={textStyle}>{value}</Text>
        </View>
      ))}
      {!!data.example && (list ? (
        // The sentence and the button that says it, side by side: a heading
        // row of its own for one small button was most of the card's height.
        <View style={styles.listExample}>
          <View style={styles.listExampleText}>
            <Text style={labelStyle}>Example</Text>
            <Text style={textStyle}>{data.example}</Text>
          </View>
          <PlayButton iconOnly small iconSize={18} text={data.example} languageCode={data.language_code} label="Play example sentence" />
        </View>
      ) : (
        <View style={[styles.exampleBox, practice && styles.practiceExample]}>
          <View style={styles.exampleHeading}>
            <Text style={labelStyle}>Example</Text>
            <PlayButton iconOnly iconSize={18} text={data.example} languageCode={data.language_code} label="Play example sentence" />
          </View>
          <Text style={textStyle}>{data.example}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  playIconButton: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center' },
  playIconButtonLarge: { width: 48, height: 48 },
  editor: { marginTop: space[3], paddingTop: space[3], borderTopWidth: 1, borderTopColor: colors.line, gap: space[2] },
  sectionTitle: { ...type.small, color: colors.text },
  hint: { ...type.caption, color: colors.sub },
  inputGroup: { gap: space[1] },
  label: { ...type.caption, color: colors.text },
  kindRow: { flexDirection: 'row', gap: space[2] },
  kind: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.faint, borderRadius: radius.sm },
  kindChosen: { borderColor: colors.action, backgroundColor: colors.tint },
  kindText: { ...type.small, color: colors.text },
  kindTextChosen: { color: colors.sub },
  playButton: { minHeight: 44, minWidth: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: space[1], paddingVertical: space[1], paddingRight: space[2] },
  playButtonCentred: { alignSelf: 'center', paddingHorizontal: space[2] },
  playText: { ...type.caption, color: colors.sub },
  details: { gap: space[5], marginTop: space[5] },
  practiceDetails: { gap: space[3], marginTop: space.hair },
  practiceDetailRow: { paddingTop: space[0], gap: space[1] },
  practiceDetailLabel: { ...type.caption, fontFamily: type.caption.fontFamily, color: colors.faint },
  practiceDetailText: { ...type.small, color: colors.text },
  practiceExample: { padding: space[3], borderRadius: radius.md, backgroundColor: colors.panel, gap: space[1] },
  detailRow: { gap: space[2], paddingTop: space[4] },
  detailLabel: { ...type.small, fontFamily: fonts.semibold, color: colors.text },
  detailText: { ...type.body, color: colors.text },
  exampleBox: { gap: space[2], paddingTop: space[3] },
  exampleHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[3] },

  // A card among others (variant `list`). One step between its facts, and the
  // label sitting on its value: the eye goes down a column of small grey words
  // and reads across to what each one is.
  listDetails: { gap: space[3], marginTop: space[2] },
  listRow: { gap: space.hair, paddingTop: space[0] },
  listLabel: { ...type.caption, fontFamily: type.caption.fontFamily, color: colors.faint },
  listText: { ...type.small, color: colors.text },
  listExample: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  listExampleText: { flex: 1, gap: space.hair },
  playIconButtonSmall: { width: 36, height: 36 },
  // Shorter than a button on its own: it is a line of the card here, and the
  // room above and below it (hitSlop) still answers a finger.
  playButtonCaptioned: { gap: space[2], alignSelf: 'stretch', paddingRight: space[0], minHeight: 32, paddingVertical: space[0] },
  playCaption: { ...type.small, color: colors.sub, flexShrink: 1 },
  termSound: { marginBottom: space[2] },
});
