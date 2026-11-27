/**
 * Lifting a form clear of the keyboard, and nothing else.
 *
 * Signing in used to hand the whole page to KeyboardAvoidingView: the screen
 * shrank, the scroll view moved everything up by however much it took, and the
 * wordmark went up under the clock with it. A page that slides away when you
 * touch it is a page that has lost its place.
 *
 * What actually has to move is small — the fields and the button that sends
 * them — and how far is known exactly: until the button's bottom edge is a
 * little above the keyboard's top. So that is all this does. Whatever is not
 * wrapped in `style` stays where it was.
 *
 *   const lift = useKeyboardLift();
 *   <Animated.View style={lift.style}> …fields…
 *     <View ref={lift.target} collapsable={false}><Button … /></View>
 *   </Animated.View>
 *
 * iOS only. Android resizes the window under the keyboard itself, and moving
 * things a second time on top of that would overshoot.
 */

import { useCallback, useEffect, useRef } from 'react';
import { Keyboard, Platform, type KeyboardEvent, type View } from 'react-native';
import { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

/** Air between the button and the keyboard: enough that the button's ledge is
 *  not sitting on the keys. */
const GAP = 12;
/** What the system keyboard takes to arrive, where the event does not say. */
const KEYBOARD_MS = 250;

/** How far up, in points: the button's bottom to just above the keyboard's top.
 *  Never downward — a button already clear of the keyboard stays put. */
export function liftFor(buttonBottom: number, keyboardTop: number, gap: number = GAP): number {
  return Math.max(0, Math.round(buttonBottom + gap - keyboardTop));
}

export function useKeyboardLift() {
  const target = useRef<View>(null);
  const lift = useSharedValue(0);

  /** Where the button's bottom edge is with nothing lifted, in the window.
   *  Measured at rest and kept: measuring while it is up, or on its way down,
   *  would read the place it has been moved to. */
  const rest = useRef<number | null>(null);
  /** The layout or the scroll has moved since `rest` was read. */
  const stale = useRef(true);
  const lifted = useRef(0);
  /** When the form will be back down, so a measurement is not taken mid-fall. */
  const settledAt = useRef(0);

  /** Call when what is above the button may have changed size or been scrolled. */
  const remeasure = useCallback(() => { stale.current = true; }, []);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;

    const move = (to: number, duration: number) => {
      if (to === 0 && lifted.current !== 0) settledAt.current = Date.now() + duration;
      lifted.current = to;
      lift.value = withTiming(to, { duration, easing: Easing.bezier(0.33, 1, 0.68, 1) });
    };

    const rise = (event: KeyboardEvent) => {
      const keyboardTop = event.endCoordinates.screenY;
      const duration = event.duration || KEYBOARD_MS;
      const atRest = lifted.current === 0 && Date.now() >= settledAt.current;
      if (atRest && (stale.current || rest.current === null) && target.current) {
        target.current.measureInWindow((_x, y, _width, height) => {
          if (!Number.isFinite(y) || !height) return;
          rest.current = y + height;
          stale.current = false;
          move(liftFor(rest.current, keyboardTop), duration);
        });
        return;
      }
      if (rest.current !== null) move(liftFor(rest.current, keyboardTop), duration);
    };

    // Shown, and shown again at another height: the email keyboard and the
    // password one are not the same size.
    const shown = Keyboard.addListener('keyboardWillShow', rise);
    const hidden = Keyboard.addListener('keyboardWillHide', (event) => move(0, event.duration || KEYBOARD_MS));
    return () => { shown.remove(); hidden.remove(); };
  }, [lift]);

  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -lift.value }] }));

  return { target, style, remeasure };
}
