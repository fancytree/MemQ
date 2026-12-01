/**
 * The moment someone becomes Pro.
 *
 * Shown once, right after a purchase goes through and the paywall has closed. It
 * used to be a "Success!" dialog raised inside the paywall, which went down with
 * the sheet and left it standing empty and white. Now the sheet just closes and
 * this comes up in its place: the character jumps for it, says it in one line,
 * and the button takes them back to what they were doing.
 *
 * It speaks the same language as the end of a practice session (app/quiz.tsx,
 * PracticeComplete): the lime gradient, the character springing in, a title, one
 * line, one button.
 */
import { Button } from '@/components/ui/Button';
import { MascotRig } from '@/components/mascot/rig/MascotRig';
import { colors, fonts, space, type } from '@/theme';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Modal, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const MASCOT = 220;

export function ProWelcome({ visible, onDone }: { visible: boolean; onDone: () => void }) {
  const entrance = useRef(new Animated.Value(0)).current;
  const jump = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) { entrance.setValue(0); jump.setValue(0); return; }
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((reduceMotion) => {
      if (!active) return;
      if (reduceMotion) { entrance.setValue(1); jump.setValue(1); return; }
      Animated.parallel([
        Animated.spring(entrance, { toValue: 1, useNativeDriver: true, friction: 7, tension: 65 }),
        Animated.sequence([
          Animated.delay(140),
          Animated.spring(jump, { toValue: 1, useNativeDriver: true, friction: 4, tension: 90 }),
        ]),
      ]).start();
    }).catch(() => { if (active) { entrance.setValue(1); jump.setValue(1); } });
    return () => { active = false; entrance.stopAnimation(); jump.stopAnimation(); };
  }, [visible, entrance, jump]);

  if (!visible) return null;

  const rise = (from: number) => entrance.interpolate({ inputRange: [0, 1], outputRange: [from, 0] });

  return (
    <Modal visible transparent={false} animationType="fade" statusBarTranslucent onRequestClose={onDone}>
      <View style={styles.container}>
        <LinearGradient pointerEvents="none"
          colors={[colors.limePale, colors.limeBright, colors.limeSurface, colors.bg]}
          locations={[0, 0.3, 0.55, 1]} style={StyleSheet.absoluteFill} />
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
          <View style={styles.content}>
            <Animated.View style={{
              transform: [
                { translateY: jump.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) },
                { scale: jump.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) },
              ],
            }}>
              <MascotRig width={MASCOT} mood="excited" />
            </Animated.View>
            <Animated.View style={[styles.words, { opacity: entrance, transform: [{ translateY: rise(20) }] }]}>
              <Text accessibilityRole="header" style={styles.title}>
                You’re <Text style={styles.pro}>Pro</Text> now.
              </Text>
              <Text style={styles.copy}>2,000 AI credits a month and longer PDFs are yours.</Text>
            </Animated.View>
          </View>
          <Animated.View style={[styles.actions, { opacity: entrance }]}>
            <Button size="xl" label="Let’s go" onPress={onDone} />
          </Animated.View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  safe: { flex: 1, paddingHorizontal: space[5] },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space[5] },
  words: { alignItems: 'center', gap: space[2] },
  title: { ...type.display, color: colors.text, textAlign: 'center' },
  pro: { color: colors.action },
  copy: { ...type.body, fontFamily: fonts.medium, color: colors.sub, textAlign: 'center', maxWidth: 300 },
  actions: { paddingBottom: space[4] },
});
