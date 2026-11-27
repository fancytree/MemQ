/**
 * Where someone stands with the month's AI credits, as a card: the number left,
 * out of how many, and how far through them they are.
 *
 * Two places, one card. At the top of the credits page it is the one large
 * thing there. On the settings page it is the first thing under the name, and
 * pressing it opens that page — it used to be a row among the settings, under a
 * heading that said "AI", and looked like one more thing to configure. It is
 * not a setting; it is something the account has.
 *
 * So it is set the way the app sets the one thing a screen is for: reversed out
 * of the deep purple, with the lime the rest of the app is lit by as the measure
 * of how much is left, and the lip of a deeper purple that the buttons stand on.
 * A pale version was tried on the settings page; its lip could not be seen
 * against the cream, and two purples for one card was one too many.
 *
 * The number counts up and the measure grows when the card arrives, as numbers
 * do everywhere else in the app (components/motion/Grow).
 *
 * A free account has the way to more on the card itself, beside the day the
 * count comes back. It used to be a card of its own next to this one — a white
 * one above it on the settings page, a pale one under it on the credits page —
 * so "you have 50" and "you could have more" were two things to read where they
 * are one. The button is the app's own, white on the purple — the filled one
 * would be purple on purple — and flat: the card is the thing standing on a lip,
 * and a second lip on the button inside it was one raised thing on another.
 *
 * Three things, top to bottom, all hanging from one left edge: how many are left,
 * as a bar that is full when they all are, and when they come back beside the way
 * to more. There was a spark on a tile beside the number as well, white and then
 * deep purple; either way it was a fourth thing saying what the large spark behind
 * the card already says, and it pushed the caption in from the edge the bar and
 * the footnote start at. The bar used to measure what was gone, so a fresh month
 * showed an empty bar under "50 of 50" — it read as none left.
 */

import { CountUp, ProgressFill } from '@/components/motion/Grow';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import type { Credits } from '@/lib/aiCredits';
import { colors, fonts, radius, space, type } from '@/theme';
import { oneLine } from '@/theme/typography';
import { StyleSheet, Text, View } from 'react-native';

const count = (n: number) => n.toLocaleString('en-US');

export function CreditsCard({ credits, onPress, onUpgrade }: {
  credits: Credits;
  /** Given where the card is the way in to the credits page. */
  onPress?: () => void;
  /** Opens what Pro is. Only ever offered to an account that does not pay. */
  onUpgrade?: () => void;
}) {
  /** What is left, so the bar is full on the first of the month and empties. */
  const share = Math.max(0, Math.min(1, credits.left / credits.limit));
  const offer = !credits.isPro && onUpgrade ? onUpgrade : null;
  return (
    <Card pad="lg" gap={space[4]} onPress={onPress} style={styles.shell} faceStyle={styles.face}
      accessibilityLabel={onPress
        ? `${count(credits.left)} of ${count(credits.limit)} AI credits left this month. Open AI credits.`
        : undefined}
      // A card that is itself a button is read as one thing, and what is on it
      // cannot be reached by a screen reader: the offer is one of its actions.
      accessibilityActions={onPress && offer ? [{ name: UPGRADE, label: UPGRADE_LABEL }] : undefined}
      onAccessibilityAction={onPress && offer
        ? (event) => { if (event.nativeEvent.actionName === UPGRADE) offer(); }
        : undefined}>
      {/* The AI spark, far larger than a sign and run off the corner, so it is
          ground rather than one more thing to read. */}
      <View pointerEvents="none" style={styles.mark}>
        <Icon name="sparkle" size={MARK} color={colors.chartBar} />
      </View>
      <View style={styles.standing}>
        {/* The caption sits on the number's baseline: one line to read, not two. */}
        <View style={styles.figures} accessible accessibilityLabel={`${count(credits.left)} of ${count(credits.limit)} AI credits left this month`}>
          <CountUp value={credits.left} format={count} style={styles.left} />
          <Text style={styles.of}>of {count(credits.limit)} AI credits left</Text>
        </View>
        {onPress && <Icon name="chevronRight" size={20} color={colors.tint} />}
      </View>
      <View style={styles.track} accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: credits.limit, now: credits.left }}>
        <ProgressFill pct={share * 100} style={styles.fill} />
      </View>
      <View style={styles.foot}>
        <Text style={styles.note}>
          {credits.out ? `All used. Back to ${count(credits.limit)} on ${credits.resets}.` : `Back to ${count(credits.limit)} on ${credits.resets}.`}
        </Text>
        {/* Its own press: on the settings page the card around it opens the
            credits page, and the touch that lands here goes no further. */}
        {offer && <Button label={UPGRADE_LABEL} size="sm" tone={UPGRADE_TONE} flat onPress={offer} />}
      </View>
    </Card>
  );
}

/** How large the spark behind the card is drawn. */
const MARK = 168;
/** The share of the display face's size it leaves blank above its figures. */
const CAP_GAP = 0.38;
/** The words every other way to the paywall uses (components/CreditsLine). */
const UPGRADE_LABEL = 'See Pro';
const UPGRADE = 'upgrade';
/** White on the purple. It is flat, so the shell is never drawn. */
const UPGRADE_TONE = { shell: colors.surf, face: colors.surf, label: colors.action };

const styles = StyleSheet.create({
  // The lip under a deep face is the deeper purple the buttons stand on.
  shell: { backgroundColor: colors.actionShell },
  face: { backgroundColor: colors.action, overflow: 'hidden' },
  mark: { position: 'absolute', right: -MARK * 0.22, top: -MARK * 0.2, opacity: 0.3 },
  // Pulled up by what Oswald keeps empty above its digits, so the room above the
  // number is the card's padding and not half as much again.
  standing: {
    flexDirection: 'row', alignItems: 'center', gap: space[3],
    marginTop: -Math.round(type.display.fontSize * CAP_GAP),
  },
  figures: { flex: 1, flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: space[2] },
  left: { ...oneLine(type.display), color: colors.surf },
  of: { ...type.small, color: colors.tint },
  track: { height: space[2], borderRadius: radius.pill, backgroundColor: colors.actionShell, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.limeBright },
  foot: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  note: { ...type.caption, fontFamily: fonts.regular, color: colors.tint, flex: 1 },
});
