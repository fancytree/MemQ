import { ScrollView, View, ViewStyle, StyleProp, StyleSheet } from 'react-native';
import { colors } from '@/theme';
import type { ReactNode } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface EdBaseProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Bottom inset to clear the tab bar — defaults to 70 when rendered inside (tabs). */
  bottomInset?: number;
  /** The screen reaches the bottom edge and keeps the home indicator clear itself.
   *  For a screen whose last thing is a surface of its own — the chat's composer —
   *  where padding here would show the page's ground below it as a strip, and the
   *  panel would stop short of the edge instead of being part of it. */
  edgeBottom?: boolean;
  scroll?: boolean;
}

/**
 * Editorial base surface. White canvas, scroll by default,
 * with bottom padding so the tab bar's elevated FAB doesn't cover content.
 */
export function EdBase({ children, style, bottomInset = 70, edgeBottom = false, scroll = true }: EdBaseProps) {
  const insets = useSafeAreaInsets();
  const topInset = insets.top;
  const safeBottom = edgeBottom ? 0 : Math.max(bottomInset, insets.bottom);

  if (!scroll) {
    return (
      <View style={[styles.root, { paddingTop: topInset, paddingBottom: safeBottom }, style]}>
        {children}
      </View>
    );
  }
  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[{ paddingTop: topInset, paddingBottom: safeBottom }, style]}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
});
