/**
 * Keeping one thing in a scrolling page clear of the keyboard.
 *
 * On the screens where cards are made, the box you type in is a card with a row
 * of actions and the month's credits under it. The keyboard came up over the
 * bottom of that card: the line that says what generating costs was the first
 * thing it covered, and on a small phone the Generate row went with it.
 *
 * So when the keyboard arrives the page is scrolled just far enough that the
 * foot of that card sits a little above it — and given room at the bottom to be
 * scrolled that far, which a page that ended at the card would not have. When
 * what was typed makes the card taller, it is done again.
 *
 *   const reveal = useKeyboardReveal();
 *   <ScrollView ref={reveal.scroll} onScroll={reveal.onScroll} scrollEventThrottle={16}
 *     contentContainerStyle={[styles.body, { paddingBottom: base + reveal.room }]}>
 *     <Card> … <View ref={reveal.foot} collapsable={false} onLayout={reveal.again} /></Card>
 *
 * Scrolled rather than slid (lib/useKeyboardLift.ts, on the sign-in screens):
 * this page is longer than the screen and already scrolls, so the way to bring
 * part of it into view is the way the person would do it themselves.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard, Platform, type KeyboardEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView, type View,
} from 'react-native';

/** Air between the foot of the card and the keyboard. */
const GAP = 12;

/** How far to scroll on, in points, so that `foot` clears `keyboardTop`. Never
 *  back: something already clear of the keyboard is left where it is. */
export function revealBy(foot: number, keyboardTop: number, gap: number = GAP): number {
  return Math.max(0, Math.round(foot + gap - keyboardTop));
}

export function useKeyboardReveal() {
  const scroll = useRef<ScrollView>(null);
  const foot = useRef<View>(null);
  const offset = useRef(0);
  /** The keyboard's top edge while it is up, in the window; null when down. */
  const keyboardTop = useRef<number | null>(null);
  /** Room added under the page while the keyboard is up, so it can be scrolled
   *  far enough. The keyboard's own height: what it has taken from the screen. */
  const [room, setRoom] = useState(0);

  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = event.nativeEvent.contentOffset.y;
  }, []);

  const bring = useCallback(() => {
    const top = keyboardTop.current;
    if (top === null || !foot.current) return;
    foot.current.measureInWindow((_x, y) => {
      if (!Number.isFinite(y) || keyboardTop.current === null) return;
      const by = revealBy(y, top);
      if (by > 0) scroll.current?.scrollTo({ y: offset.current + by, animated: true });
    });
  }, []);

  useEffect(() => {
    const showing = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hiding = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const shown = Keyboard.addListener(showing, (event: KeyboardEvent) => {
      keyboardTop.current = event.endCoordinates.screenY;
      setRoom(event.endCoordinates.height);
      // After the room has been laid out: a page cannot be scrolled past an end
      // it does not have yet.
      setTimeout(bring, 50);
    });
    const hidden = Keyboard.addListener(hiding, () => {
      keyboardTop.current = null;
      setRoom(0);
    });
    return () => { shown.remove(); hidden.remove(); };
  }, [bring]);

  /** The card changed size. If the keyboard is up, bring its foot back into view. */
  const again = useCallback(() => { if (keyboardTop.current !== null) bring(); }, [bring]);

  return { scroll, foot, onScroll, room, again };
}
