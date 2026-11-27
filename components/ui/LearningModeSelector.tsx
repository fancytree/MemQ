import { Icon } from '@/components/ui/Icon';
import { Card } from './Card';
import { Toggle } from '@/components/ui/Toggle';
import { space, radius, type, colors, fonts } from '@/theme';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

type LearningMode = 'knowledge' | 'language';

/** Knowledge is the default; the switch enables the language-specific flow.
 *
 * `nudge` is for the screen turning the switch itself (app/create.tsx, when what
 * was typed is a language): each new value makes the card swell a little and
 * settle while the switch slides over, so a change nobody pressed for is seen
 * happening rather than found later. */
export function LearningModeSelector({ value, onChange, disabled = false, nudge = 0 }: {
  value: LearningMode;
  onChange: (value: LearningMode) => void;
  disabled?: boolean;
  nudge?: number;
}) {
  const isLanguage = value === 'language';
  const still = useReducedMotion();
  const scale = useSharedValue(1);
  useEffect(() => {
    if (!nudge || still) return;
    scale.value = withSequence(
      withTiming(1.04, { duration: 180, easing: Easing.out(Easing.cubic) }),
      withTiming(1, { duration: 260, easing: Easing.inOut(Easing.cubic) }),
    );
  }, [nudge, still, scale]);
  const swell = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={swell}>
    <Card pad="sm" gap={space[3]} faceStyle={styles.face}>
      <View style={styles.icon}><Icon name="globe" size={19} color={colors.sub} /></View>
      <Text style={styles.label}>Language</Text>
      <Toggle value={isLanguage} disabled={disabled}
        label="Language learning mode"
        hint="When off, the lesson uses Knowledge mode."
        onValueChange={(on) => onChange(on ? 'language' : 'knowledge')} />
    </Card>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  face: { minHeight: 58, flexDirection: 'row', alignItems: 'center' },
  icon: {
    width: 42, height: 42, borderRadius: radius.md, backgroundColor: colors.limeSurface,
    alignItems: 'center', justifyContent: 'center',
  },
  label: { ...type.body, fontFamily: fonts.semibold, flex: 1, color: colors.text },

});
