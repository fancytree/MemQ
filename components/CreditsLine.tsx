/**
 * Where someone stands with the month's AI credits, in one line.
 *
 * Under the box on the create screens it is always there for a free account:
 * that is where credits are spent three at a time, and a number that only shows
 * up when it is nearly gone is a number nobody planned around. Everywhere else
 * — the chat, a paying account — it stays out of the way until there is little
 * left, and then says so.
 *
 * Pro is offered beside it only when it would help: when little is left or none.
 * Never to someone who already pays.
 *
 * The line can be tapped. "Credits" is our word, so the person who wonders what
 * one is can open the page that says — what they are spent on, where this
 * month's went (app/credits.tsx) — rather than being left to work it out from
 * what disappears.
 */

import { creditsLabel, type Credits } from '@/lib/aiCredits';
import { colors, fonts, space, type } from '@/theme';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

/** What the line says. Beside something that spends credits it says what that
 *  takes as well as what is left: "left" alone leaves the person to find out
 *  the price by pressing the button and watching the number drop. */
export function creditsLine(credits: Credits, uses?: { action: string; cost: number }): string {
  const left = creditsLabel(credits);
  if (!uses || credits.out) return left;
  return `${credits.left} AI ${credits.left === 1 ? 'credit' : 'credits'} left · ${uses.action} uses ${uses.cost}`;
}

export function CreditsLine({ credits, always = false, onUpgrade, uses, style }: {
  /** Null while it is not known: nothing is drawn. */
  credits: Credits | null;
  /** Show it even when plenty is left. For the place credits are mostly spent. */
  always?: boolean;
  onUpgrade: () => void;
  /** The action this line sits under, and what it costs: "Generate", 3. */
  uses?: { action: string; cost: number };
  style?: StyleProp<ViewStyle>;
}) {
  if (!credits) return null;
  // A paying account is only told when it is running low; nobody else needs it
  // in the chat until it matters.
  if (!credits.low && (credits.isPro || !always)) return null;
  const offer = !credits.isPro && credits.low;
  const words = creditsLine(credits, uses);
  return (
    <View style={[styles.line, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${words}. Open AI credits.`}
        hitSlop={space[2]}
        onPress={() => router.push('/credits' as never)}
        style={styles.words}
      >
        <Text style={[styles.text, credits.out && styles.out]}>{words}</Text>
      </Pressable>
      {offer && (
        <Pressable accessibilityRole="button" onPress={onUpgrade} hitSlop={space[2]} style={styles.offer}>
          <Text style={styles.offerText}>See Pro</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[2], minHeight: 28 },
  words: { flexShrink: 1 },
  text: { ...type.caption, fontFamily: fonts.regular, color: colors.sub },
  out: { color: colors.text, fontFamily: fonts.medium },
  offer: { justifyContent: 'center' },
  offerText: { ...type.caption, fontFamily: fonts.semibold, color: colors.action },
});
