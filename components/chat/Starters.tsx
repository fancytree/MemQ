/**
 * A few things to say, offered above the box.
 *
 * On an empty conversation they are a way in: an empty chat asks an open question
 * and most people have no answer to it — not because they want nothing, but
 * because they do not yet know what this thing can do. Three examples answer that
 * faster than any sentence of instructions.
 *
 * After an answer they are the next move, which is a different job done by the
 * same thing. Someone who has just been told what spaced repetition is rarely
 * wants to type; they want the obvious next step, and "make cards from this" is
 * a whole sentence they should not have to write. Keeping both in one place, just
 * above the box, means that spot always answers the same question: what could I
 * say next?
 *
 * They sit just above the box, not under the opening line at the top: that is
 * where the hand already is, and where the thing they fill in lives.
 *
 * Tapping one writes it into the box rather than sending it. The suggestion is a
 * starting point — most people want to change a word before they ask — and the
 * difference between a draft and a sent message is the difference between a
 * suggestion and a decision made for them.
 *
 * They are buttons, not chips. The Chip component is for picking one of a set and
 * carries a chosen state; these do something the moment they are touched and keep
 * nothing. They are stacked rather than laid in a row because a useful example is
 * a sentence, and sentences do not fit in pills.
 *
 * Drawn as lines, not as objects: a small mark and the sentence, on the page's
 * own ground. They were cards first — shell, face, a lip to press into — and
 * three of them above the box came out as heavy as the answer above them. Boxed
 * in outlines they were still three objects, and set on the composer's panel they
 * stopped being suggestions and started looking like three empty inputs. What is
 * left is what they are: things you could say. The press fades them, which is as
 * much as a line of text needs to say it was touched.
 *
 * Each screen writes its own, because what is worth suggesting depends on what
 * that line can actually do — suggesting something the model has no tool for is
 * worse than suggesting nothing. See ChatShell's `starters`.
 */

import { Icon, type IconName } from '@/components/ui/Icon';
import { colors, fonts, space, type } from '@/theme';
import { Pressable, StyleSheet, Text, View } from 'react-native';

/** One thing to say, and the mark that says what kind of thing it is. */
export type Starter = { text: string; icon: IconName };

export function Starters({ starters, onPick }: {
  starters: Starter[];
  /** Given the text to put in the box, exactly as it is written on the button. */
  onPick: (text: string) => void;
}) {
  if (!starters.length) return null;
  return (
    <View style={styles.list} accessibilityRole="menu">
      {starters.map(({ text, icon }) => (
        <Pressable key={text} accessibilityRole="button" accessibilityLabel={text}
          onPress={() => onPick(text)}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          {/* The mark is at the start, and it is this line's own: a globe for a
              language, a clock for how forgetting works. One mark repeated three
              times is decoration; a different one says, before the sentence is
              read, what kind of thing it is. Nothing at the end: an arrow there
              would say this is sent, and it is not — it lands in the box to
              change or send yourself. */}
          <Icon name={icon} size={18} color={colors.faint} />
          <Text style={styles.text}>{text}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  /* Above the bar, on the page's ground: close enough to read as the answer to
   * "what could I say next?", far enough not to be part of the box. */
  list: { paddingHorizontal: space[4], paddingBottom: space[3] },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingVertical: space[2],
  },
  pressed: { opacity: 0.55 },
  text: { ...type.small, fontFamily: fonts.regular, color: colors.text, flexShrink: 1 },
});
