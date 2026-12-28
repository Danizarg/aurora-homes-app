import { useEffect, useEffectEvent, useState } from "react";
import { Modal, Platform, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Image } from "expo-image";
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { GestureDetector, GestureHandlerRootView, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, motion, spacing, typography } from "../../constants/theme";
import { IconButton } from "../ui/IconButton";
import { useT } from "../../lib/i18n/native";
import { isEdited } from "../../lib/listings/photoSort";
import { DOUBLE_TAP_ZOOM, clampPlacement, pageAfterSwipe, zoomAround } from "../../lib/listings/zoom";
import type { ListingImage } from "../../types";
import { EditedLabel } from "./EditedLabel";

interface PhotoViewerProps {
  images: ListingImage[];
  /** The photo to open on; null keeps the viewer closed. */
  index: number | null;
  /** Called with the photo that was showing, so the gallery behind can follow. */
  onClose: (index: number) => void;
}

/** Full-screen photos: swipe between them, pinch or double-tap to zoom, drag a zoomed one around. */
export function PhotoViewer({ images, index, onClose }: PhotoViewerProps) {
  return (
    <Modal visible={index !== null} animationType="fade" statusBarTranslucent onRequestClose={() => onClose(index ?? 0)}>
      {/* A modal is its own window, so gestures need their own root in it. */}
      <GestureHandlerRootView style={styles.root}>
        {index !== null ? <Stage images={images} first={index} onClose={onClose} /> : null}
      </GestureHandlerRootView>
    </Modal>
  );
}

function Stage({ images, first, onClose }: { images: ListingImage[]; first: number; onClose: (index: number) => void }) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const count = images.length;
  const [index, setIndex] = useState(first);

  // Which photo is in the middle, in photos: 1.5 is halfway between the second and the third.
  const position = useSharedValue(first);
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  // Where the photo was when the fingers went down.
  const from = useSharedValue({ scale: 1, x: 0, y: 0, page: first, swiping: false });

  const pinch = usePinchGesture({
    onActivate: () => {
      "worklet";
      from.set({ ...from.get(), scale: scale.get(), x: x.get(), y: y.get(), swiping: false });
    },
    onUpdate: (e) => {
      "worklet";
      const start = from.get();
      const next = zoomAround(start, start.scale * e.scale, { x: e.focalX, y: e.focalY }, { width, height });
      scale.set(next.scale);
      x.set(next.x);
      y.set(next.y);
    },
  });

  const pan = usePanGesture({
    maxPointers: 1,
    minDistance: 8,
    onActivate: () => {
      "worklet";
      from.set({ scale: scale.get(), x: x.get(), y: y.get(), page: Math.round(position.get()), swiping: scale.get() <= 1.01 });
    },
    onUpdate: (e) => {
      "worklet";
      const start = from.get();
      if (start.swiping) {
        const at = start.page - e.translationX / width;
        // Past the first or last photo it gives a little, then holds.
        position.set(at < 0 ? at / 3 : at > count - 1 ? count - 1 + (at - count + 1) / 3 : at);
        return;
      }
      const next = clampPlacement({ scale: scale.get(), x: start.x + e.translationX, y: start.y + e.translationY }, { width, height });
      x.set(next.x);
      y.set(next.y);
    },
    onDeactivate: (e) => {
      "worklet";
      const start = from.get();
      // A swipe turned into a pinch halfway still has to settle on a photo.
      if (!start.swiping && Math.abs(position.get() - start.page) < 0.001) return;
      const page = e.canceled ? start.page : pageAfterSwipe(start.page, e.translationX, e.velocityX, width, count);
      position.set(withTiming(page, { duration: motion.swap }));
      scheduleOnRN(setIndex, page);
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: (e) => {
      "worklet";
      const zoomed = scale.get() > 1.01;
      const next = zoomed ? { scale: 1, x: 0, y: 0 } : zoomAround({ scale: 1, x: 0, y: 0 }, DOUBLE_TAP_ZOOM, { x: e.x, y: e.y }, { width, height });
      scale.set(withTiming(next.scale, { duration: motion.swap }));
      x.set(withTiming(next.x, { duration: motion.swap }));
      y.set(withTiming(next.y, { duration: motion.swap }));
    },
  });

  const gestures = useSimultaneousGestures(pinch, pan, doubleTap);
  const track = useAnimatedStyle(() => ({ transform: [{ translateX: -position.get() * width }] }));

  function go(to: number) {
    scale.set(1);
    x.set(0);
    y.set(0);
    position.set(withTiming(to, { duration: motion.swap }));
    setIndex(to);
  }

  // Arrow keys in the browser. Escape already closes the window (onRequestClose).
  const onArrow = useEffectEvent((e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const to = index + step;
    if (step !== 0 && to >= 0 && to < count) go(to);
  });
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const listen = (e: KeyboardEvent) => onArrow(e);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  const current = images[index];
  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <GestureDetector gesture={gestures}>
        <View style={styles.stage} accessible accessibilityRole="image" accessibilityLabel={t("gallery.counter", { n: index + 1, total: count })}>
          <Animated.View style={[styles.track, track]}>
            {images.map((image, i) =>
              // Only the photo on screen and its neighbours are loaded.
              Math.abs(i - index) <= 1 ? <Photo key={image.id} image={image} start={i * width} width={width} height={height} zoom={i === index ? { scale, x, y } : null} /> : null
            )}
          </Animated.View>
        </View>
      </GestureDetector>

      <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]} pointerEvents="box-none">
        <Text style={styles.counter} accessibilityLiveRegion="polite">{t("gallery.counter", { n: index + 1, total: count })}</Text>
        <IconButton icon="close" size={40} variant="plain" color={colors.white} accessibilityLabel={t("common.close")} onPress={() => onClose(index)} style={styles.button} />
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing.md }]} pointerEvents="box-none">
        {current && isEdited(current) ? (
          <View style={styles.edited} pointerEvents="none">
            <EditedLabel kind={current.kind} style={styles.editedLabel} />
            <Text style={styles.note}>{t("gallery.editedNote")}</Text>
          </View>
        ) : null}
        {count > 1 ? (
          <View style={styles.arrows} pointerEvents="box-none">
            <IconButton icon="chevron-back" size={40} variant="plain" color={colors.white} disabled={index === 0} accessibilityLabel={t("gallery.previous")} onPress={() => go(index - 1)} style={styles.button} />
            <IconButton icon="chevron-forward" size={40} variant="plain" color={colors.white} disabled={index === count - 1} accessibilityLabel={t("gallery.next")} onPress={() => go(index + 1)} style={styles.button} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

interface Zoom {
  scale: SharedValue<number>;
  x: SharedValue<number>;
  y: SharedValue<number>;
}

function Photo({ image, start, width, height, zoom }: { image: ListingImage; start: number; width: number; height: number; zoom: Zoom | null }) {
  const placed = useAnimatedStyle(() =>
    zoom ? { transform: [{ translateX: zoom.x.get() }, { translateY: zoom.y.get() }, { scale: zoom.scale.get() }] } : { transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] }
  );
  return (
    <Animated.View style={[{ position: "absolute", start, top: 0, width, height }, placed]}>
      <Image source={{ uri: image.uri }} style={StyleSheet.absoluteFill} contentFit="contain" transition={motion.image} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.black },
  // Swipes and photos both run from the left here, in every language.
  stage: { flex: 1, overflow: "hidden", direction: "ltr" },
  track: { flex: 1 },
  top: { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.md },
  counter: { ...typography.smallBold, color: colors.white, backgroundColor: colors.overlayPill, paddingVertical: 6, paddingHorizontal: spacing.md, borderRadius: 999, overflow: "hidden" },
  button: { backgroundColor: colors.overlayPill },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: spacing.md, gap: spacing.md },
  edited: { alignItems: "center", gap: spacing.sm },
  editedLabel: { position: "relative", start: 0, bottom: 0 },
  note: { ...typography.micro, color: colors.white, textAlign: "center", backgroundColor: colors.overlayPill, padding: spacing.sm, borderRadius: 8, overflow: "hidden" },
  arrows: { direction: "ltr", flexDirection: "row", justifyContent: "space-between" },
});
