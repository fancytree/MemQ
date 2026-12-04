/**
 * A line at the bottom of the screen saying what the app just did on the
 * person's behalf, with one way to take it back.
 *
 * For something done without being asked — the create page turning Language on
 * because what was typed is a language (app/create.tsx). A dialog would stop
 * them typing to ask about something already done; a snackbar says it and gets
 * out of the way. It leaves by itself after a few seconds, or as soon as its
 * action is pressed.
 *
 * It sits above the keyboard when the keyboard is up: on the create page it
 * appears while they are typing, and a note under the keys is a note nobody saw.
 *
 *   const [snack, setSnack] = useState<SnackMessage | null>(null);
 *   setSnack({ id: Date.now(), message: '…', action: { label: 'Undo', onPress } });
 *   <Snackbar snack={snack} onDone={() => setSnack(null)} />
 *
 * A new `id` shows it again with a fresh timer, even with the same words.
 */

import { colors, fonts, layout, radius, space, type } from '@/theme';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Keyboard, Platform, Pressable, StyleSheet, Text } from 'react-native';
import Animated, { FadeInDown, FadeOutDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export type SnackMessage = {
  id: number;
  message: string;
  action?: { label: string; onPress: () => void };
};

/** Long enough to read a line and reach the action; short enough not to linger. */
const SHOWN_MS = 6000;

export function Snackbar({ snack, onDone }: { snack: SnackMessage | null; onDone: () => void }) {
  const still = useReducedMotion();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();

  useEffect(() => {
    if (!snack) return;
    AccessibilityInfo.announceForAccessibility(snack.action ? `${snack.message} ${snack.action.label} is available.` : snack.message);
    const timer = setTimeout(onDone, SHOWN_MS);
    return () => clearTimeout(timer);
    // Only a new message restarts the clock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snack?.id]);

  if (!snack) return null;
  return (
    <Animated.View key={snack.id} pointerEvents="box-none"
      entering={still ? undefined : FadeInDown.duration(220)} exiting={still ? undefined : FadeOutDown.duration(160)}
      style={[styles.place, { bottom: (keyboard || insets.bottom) + space[3] }]}>
      <Animated.View style={styles.bar} accessibilityLiveRegion="polite">
        <Text style={styles.message}>{snack.message}</Text>
        {snack.action && (
          <Pressable accessibilityRole="button" hitSlop={space[2]}
            onPress={() => { snack.action?.onPress(); onDone(); }}
            style={({ pressed }) => pressed && styles.pressed}>
            <Text style={styles.action}>{snack.action.label}</Text>
          </Pressable>
        )}
      </Animated.View>
    </Animated.View>
  );
}

/** How much of the window the keyboard covers, 0 when it is down. */
function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const show = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hide = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const up = Keyboard.addListener(show, (event) => setHeight(Platform.OS === 'ios' ? event.endCoordinates.height : 0));
    const down = Keyboard.addListener(hide, () => setHeight(0));
    return () => { up.remove(); down.remove(); };
  }, []);
  return height;
}

const styles = StyleSheet.create({
  place: { position: 'absolute', left: layout.screenInline, right: layout.screenInline },
  bar: {
    flexDirection: 'row', alignItems: 'center', gap: space[3],
    paddingVertical: space[3], paddingHorizontal: space[4],
    borderRadius: radius.lg, backgroundColor: colors.text,
  },
  message: { ...type.small, fontFamily: fonts.medium, color: colors.surf, flex: 1 },
  action: { ...type.small, fontFamily: fonts.semibold, color: colors.limeBright },
  pressed: { opacity: 0.6 },
});
