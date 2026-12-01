import { Button } from '@/components/ui/Button';
import { CloseButton } from '@/components/ui/RoundButtons';
import { StatusBar } from 'expo-status-bar';
import { colors, space, type } from '@/theme';
import { useState } from 'react';
import { Modal, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

/** A photo ready to crop: already redrawn upright, so its size is the size seen. */
export type CropSource = { uri: string; width: number; height: number };
type Manipulator = {
  ImageManipulator: { manipulate: (uri: string) => {
    crop: (rect: { originX: number; originY: number; width: number; height: number }) => {
      resize: (size: { width: number }) => { renderAsync: () => Promise<{ saveAsync: (options: { format: string; compress?: number }) => Promise<{ uri: string }> }> };
    };
  } };
  SaveFormat: { JPEG: string };
};

/** As large as a cover is ever drawn, and then some: it is shown at 72 points. */
const OUTPUT = 640;
const MOST_ZOOM = 5;
/** Further than any screen is wide or tall. */
const FAR = 1200;

/**
 * Choosing which square of a photo becomes the cover.
 *
 * The photo always covers the frame: at its smallest, its shorter side spans the
 * frame exactly, and it cannot be dragged so far that an edge shows inside. So
 * whatever the person settles on is a full square with nothing to fill.
 */
export function CoverCropper({ source, onCancel, onDone }: {
  source: CropSource | null;
  onCancel: () => void;
  onDone: (uri: string) => void;
}) {
  const window = useWindowDimensions();
  const frame = Math.min(window.width - space[6] * 2, 340);
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);

  const fit = source ? frame / Math.min(source.width, source.height) : 1;
  const shownWidth = source ? source.width * fit : frame;
  const shownHeight = source ? source.height * fit : frame;

  const zoom = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const start = useSharedValue({ zoom: 1, x: 0, y: 0 });

  /** How far the photo may move from the centre at this zoom and still cover the frame. */
  const limit = (size: number, scale: number) => {
    'worklet';
    return Math.max(0, (size * scale - frame) / 2);
  };
  const within = (value: number, bound: number) => {
    'worklet';
    return Math.min(bound, Math.max(-bound, value));
  };

  const pinch = Gesture.Pinch()
    .onStart(() => { start.value = { zoom: zoom.value, x: x.value, y: y.value }; })
    .onUpdate((event) => {
      const next = Math.min(MOST_ZOOM, Math.max(1, start.value.zoom * event.scale));
      // Zoomed about the frame's centre: the point there stays there.
      const grow = next / start.value.zoom;
      zoom.value = next;
      x.value = within(start.value.x * grow, limit(shownWidth, next));
      y.value = within(start.value.y * grow, limit(shownHeight, next));
    });
  const drag = Gesture.Pan()
    .averageTouches(true)
    .onStart(() => { start.value = { zoom: zoom.value, x: x.value, y: y.value }; })
    .onUpdate((event) => {
      x.value = within(start.value.x + event.translationX, limit(shownWidth, zoom.value));
      y.value = within(start.value.y + event.translationY, limit(shownHeight, zoom.value));
    });
  const gestures = Gesture.Simultaneous(pinch, drag);

  const placed = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: zoom.value }],
  }));

  const reset = () => { zoom.value = 1; x.value = 0; y.value = 0; setFailed(false); };

  const use = async () => {
    if (!source || working) return;
    setWorking(true); setFailed(false);
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const module = require('expo-image-manipulator') as Manipulator;
      // The frame, in the photo's own pixels.
      const perPixel = fit * zoom.value;
      const side = Math.min(source.width, source.height, frame / perPixel);
      const left = (shownWidth * zoom.value / 2 - frame / 2 - x.value) / perPixel;
      const top = (shownHeight * zoom.value / 2 - frame / 2 - y.value) / perPixel;
      const rect = {
        originX: Math.round(Math.min(Math.max(0, left), source.width - side)),
        originY: Math.round(Math.min(Math.max(0, top), source.height - side)),
        width: Math.floor(side), height: Math.floor(side),
      };
      const rendered = await module.ImageManipulator.manipulate(source.uri).crop(rect)
        .resize({ width: Math.min(OUTPUT, rect.width) }).renderAsync();
      const saved = await rendered.saveAsync({ format: module.SaveFormat.JPEG, compress: 0.85 });
      reset();
      onDone(saved.uri);
    } catch {
      setFailed(true);
    } finally {
      setWorking(false);
    }
  };

  const cancel = () => { reset(); onCancel(); };

  return <Modal visible={!!source} animationType="slide" presentationStyle="fullScreen" onRequestClose={cancel}>
    {/* A full-screen modal is its own window: it needs its own gesture root, and
        its own safe-area provider, or the title sits under the Dynamic Island. */}
    <GestureHandlerRootView style={styles.flex}>
      <SafeAreaProvider>
      <SafeAreaView style={styles.screen}>
        <StatusBar style="light" />
        <View style={styles.bar}><Text accessibilityRole="header" style={styles.title}>Lesson cover</Text></View>
        <GestureDetector gesture={gestures}>
          <View style={styles.stage} accessibilityLabel="Cover photo. Pinch to zoom, drag to move.">
            <View style={{ width: frame, height: frame }}>
              {source && <Animated.Image source={{ uri: source.uri }} resizeMode="stretch"
                style={[{ position: 'absolute', width: shownWidth, height: shownHeight, left: (frame - shownWidth) / 2, top: (frame - shownHeight) / 2 }, placed]} />}
              {/* The photo outside the square shows through a veil: four bands
                  around the square, each reaching past the edge of the screen. */}
              <View pointerEvents="none" style={[styles.shade, { left: -FAR, right: -FAR, top: -FAR, height: FAR }]} />
              <View pointerEvents="none" style={[styles.shade, { left: -FAR, right: -FAR, top: frame, height: FAR }]} />
              <View pointerEvents="none" style={[styles.shade, { left: -FAR, width: FAR, top: 0, height: frame }]} />
              <View pointerEvents="none" style={[styles.shade, { left: frame, width: FAR, top: 0, height: frame }]} />
              <View pointerEvents="none" style={[styles.edge, { width: frame, height: frame }]} />
            </View>
          </View>
        </GestureDetector>
        {failed && <Text accessibilityRole="alert" style={styles.error}>That photo could not be cropped. Try another.</Text>}
        <View style={styles.actions}>
          <CloseButton onPress={() => { if (!working) cancel(); }} label="Cancel" />
          <View style={styles.flex}><Button size="lg" label="Use photo" onPress={() => void use()} loading={working} /></View>
        </View>
      </SafeAreaView>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  </Modal>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // Dark all round, so the only bright thing is the square being chosen.
  screen: { flex: 1, backgroundColor: colors.darkroom, paddingBottom: space[4] },
  // The bar every page's title sits in (lesson settings' navigation and navTitle).
  bar: { paddingTop: space[3], minHeight: 64, alignItems: 'center', justifyContent: 'center' },
  title: { ...type.page, color: colors.onAction },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  shade: { position: 'absolute', backgroundColor: colors.darkroomShade },
  // Square, like the shade around it: a rounded edge on a square cut would show
  // the photo's corners outside the frame.
  edge: { position: 'absolute', left: 0, top: 0, borderWidth: 3, borderColor: colors.onAction },
  error: { ...type.body, color: colors.redL, textAlign: 'center', marginBottom: space[3] },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space[4], paddingHorizontal: space[6], paddingTop: space[4] },
});
