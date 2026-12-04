/**
 * A small "i" that opens a few lines of explanation beside itself.
 *
 * For a number whose working most people never need and a few want: the working
 * stays off the page, and the one who wonders taps the mark next to the number
 * and reads it where they were looking.
 *
 * It places itself the way the library's filter menu does (components/ui/
 * FilterMenu): measure the mark, open under it by preference and above it when
 * the room below has run out, kept inside the screen's edges, with its right
 * edge under the mark — these sit at the right of a row. A tap anywhere else puts
 * it away. It is drawn as the same white card with a lip as that menu.
 */

import { Icon } from '@/components/ui/Icon';
import { colors } from '@/theme/colors';
import { ledge } from '@/theme/ledge';
import { radius, space } from '@/theme/spacing';
import { useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeOut, useReducedMotion } from 'react-native-reanimated';

const MARK = 18;
const WIDTH = 264;
const GAP = 8;

export function InfoTip({ label, height, children }: {
  /** What it explains, for a screen reader: "How credits are counted". */
  label: string;
  /** About how tall the note is, so the side it opens on is decided before it
   *  is drawn. Measuring first would show it in the wrong place for a frame. */
  height: number;
  children: ReactNode;
}) {
  const still = useReducedMotion();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const mark = useRef<View>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number; width: number; height: number } | null>(null);

  const open = () => mark.current?.measureInWindow((x, y, width, h) => setAnchor({ x, y, width, height: h }));
  const close = () => setAnchor(null);

  const roomBelow = anchor ? windowHeight - insets.bottom - (anchor.y + anchor.height + GAP) : 0;
  const roomAbove = anchor ? anchor.y - insets.top - GAP : 0;
  const opensUp = anchor !== null && height > roomBelow && roomAbove > roomBelow;
  const place = anchor === null ? null : {
    left: Math.min(Math.max(space[3], anchor.x + anchor.width - WIDTH), windowWidth - WIDTH - space[3]),
    ...(opensUp ? { bottom: windowHeight - anchor.y + GAP } : { top: anchor.y + anchor.height + GAP }),
  };

  return (
    <>
      <Pressable ref={mark} onPress={open} hitSlop={space[3]} accessibilityRole="button"
        accessibilityLabel={label} accessibilityState={{ expanded: anchor !== null }}
        style={({ pressed }) => pressed && styles.pressed}>
        <Icon name="info" size={MARK} color={colors.faint} />
      </Pressable>
      <Modal visible={anchor !== null} transparent animationType="none" onRequestClose={close} statusBarTranslucent>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
        {place && (
          <Animated.View entering={still ? undefined : FadeIn.duration(140)} exiting={still ? undefined : FadeOut.duration(100)}
            style={[styles.shell, place]} accessibilityViewIsModal>
            <View style={styles.face}>{children}</View>
          </Animated.View>
        )}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.55 },
  shell: {
    position: 'absolute', width: WIDTH, borderRadius: radius.lg,
    backgroundColor: colors.line, paddingBottom: ledge.raised,
  },
  face: {
    borderRadius: radius.lg, backgroundColor: colors.surf, borderWidth: 1, borderColor: colors.line,
    padding: space[4], gap: space[2],
  },
});
