import { useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { GestureDetector, GestureHandlerRootView, usePanGesture } from "react-native-gesture-handler";
import { colors, motion, radius, shadow, spacing, typography } from "../../constants/theme";
import { Badge } from "../ui/Badge";
import { IconButton } from "../ui/IconButton";
import { PressableScale } from "../ui/PressableScale";
import { laidOutRtl } from "../../lib/i18n/direction";
import { useT } from "../../lib/i18n/native";
import { dropIndex, isEdited, makeCover, movePhoto, removePhoto, type EditablePhoto } from "../../lib/listings/photoSort";
import { haptic } from "../../lib/ui/haptics";
import { EditedLabel } from "./EditedLabel";

/** In a mirrored layout the cells run from the right, while fingers are still measured from the left. */
const SIDE = laidOutRtl() ? -1 : 1;
const COLUMNS = 2;
const GAP = spacing.sm + 2;
const CAPTION = 20;
const CONTROLS = 44;
const EXTRA = 36;

export type PhotoChange = "order" | "cover" | "removed";

interface PhotoGridProps {
  photos: EditablePhoto[];
  onChange: (photos: EditablePhoto[], what: PhotoChange) => void;
  /** Shows an "Add photos" tile at the end. */
  onAdd?: () => void;
  /** One more control under a photo, such as "Stage with AI". */
  extra?: (photo: EditablePhoto) => ReactNode;
  /** The page behind must hold still while a photo is being dragged. */
  onDragging?: (dragging: boolean) => void;
}

/** The owner's photos: hold and drag to reorder, or use the arrows; the star picks the cover. */
export function PhotoGrid({ photos, onChange, onAdd, extra, onDragging }: PhotoGridProps) {
  const t = useT();
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);

  const cellWidth = (width - GAP) / COLUMNS;
  const imageHeight = Math.round(cellWidth * 0.75);
  const cell = { width: cellWidth + GAP, height: imageHeight + CAPTION + CONTROLS + (extra ? EXTRA : 0) + GAP };
  const cells = photos.length + (onAdd ? 1 : 0);
  const place = (i: number) => ({ start: (i % COLUMNS) * cell.width, top: Math.floor(i / COLUMNS) * cell.height, width: cellWidth });

  function begin(from: number) {
    haptic.medium();
    setDrag({ from, over: from });
    onDragging?.(true);
  }

  function end(from: number, to: number) {
    setDrag(null);
    onDragging?.(false);
    if (from === to) return;
    haptic.select();
    onChange(movePhoto(photos, from, to), "order");
  }

  return (
    <GestureHandlerRootView style={{ height: width ? Math.ceil(cells / COLUMNS) * cell.height : undefined }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0
        ? photos.map((photo, i) => (
            <Tile
              key={photo.id}
              index={i}
              count={photos.length}
              cell={cell}
              imageHeight={imageHeight}
              photo={photo}
              style={place(i)}
              target={drag !== null && drag.over === i && drag.from !== i}
              dragging={drag?.from === i}
              onBegin={begin}
              onOver={(over) => setDrag((d) => d && { ...d, over })}
              onEnd={end}
              onMove={(to) => onChange(movePhoto(photos, i, to), "order")}
              onCover={() => onChange(makeCover(photos, photo.id), "cover")}
              onRemove={() => onChange(removePhoto(photos, photo.id), "removed")}
              extra={extra?.(photo)}
            />
          ))
        : null}
      {width > 0 && onAdd ? (
        <PressableScale pressedScale={0.97} accessibilityRole="button" accessibilityLabel={t("photos.add")} style={[styles.add, place(photos.length), { height: imageHeight }]} onPress={onAdd}>
          <Ionicons name="add" size={28} color={colors.text} />
          <Text style={styles.addText}>{t("photos.add")}</Text>
        </PressableScale>
      ) : null}
    </GestureHandlerRootView>
  );
}

interface TileProps {
  index: number;
  count: number;
  cell: { width: number; height: number };
  imageHeight: number;
  photo: EditablePhoto;
  style: { start: number; top: number; width: number };
  target: boolean;
  dragging: boolean;
  onBegin: (index: number) => void;
  onOver: (index: number) => void;
  onEnd: (from: number, to: number) => void;
  onMove: (to: number) => void;
  onCover: () => void;
  onRemove: () => void;
  extra?: ReactNode;
}

function Tile({ index, count, cell, imageHeight, photo, style, target, dragging, onBegin, onOver, onEnd, onMove, onCover, onRemove, extra }: TileProps) {
  const t = useT();
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const lift = useSharedValue(1);
  const over = useSharedValue(index);
  const { width, height } = cell;

  const pan = usePanGesture({
    // A hold first, so an ordinary swipe still scrolls the page.
    activateAfterLongPress: 220,
    onActivate: () => {
      "worklet";
      over.set(index);
      lift.set(withSpring(1.05, motion.springPress));
      scheduleOnRN(onBegin, index);
    },
    onUpdate: (e) => {
      "worklet";
      dx.set(e.translationX);
      dy.set(e.translationY);
      const at = dropIndex(index, e.translationX * SIDE, e.translationY, { width, height }, COLUMNS, count);
      if (at !== over.get()) {
        over.set(at);
        scheduleOnRN(onOver, at);
      }
    },
    onDeactivate: (e) => {
      "worklet";
      const to = e.canceled ? index : over.get();
      lift.set(withSpring(1, motion.springRelease));
      // Dropped elsewhere, the tile is laid out in its new cell; otherwise it glides back.
      dx.set(to === index ? withSpring(0, motion.springRelease) : 0);
      dy.set(to === index ? withSpring(0, motion.springRelease) : 0);
      scheduleOnRN(onEnd, index, to);
    },
  });
  const moved = useAnimatedStyle(() => ({ transform: [{ translateX: dx.get() }, { translateY: dy.get() }, { scale: lift.get() }] }));

  const n = index + 1;
  return (
    <Animated.View style={[styles.tile, style, dragging && styles.tileDragging, moved]}>
      <GestureDetector gesture={pan}>
        <View style={[styles.photo, { height: imageHeight }, target && styles.photoTarget]}>
          <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={motion.image} />
          {photo.cover ? <Badge label={t("photos.cover")} style={styles.cover} /> : null}
          <EditedLabel kind={photo.kind} style={styles.edited} />
        </View>
      </GestureDetector>
      <IconButton icon="close" size={28} variant="overlay" accessibilityLabel={`${t("common.remove")} ${n}`} onPress={onRemove} style={styles.remove} />
      <Text style={styles.caption} numberOfLines={1}>{photo.category ? t(`photoCategory.${photo.category}`) : ""}</Text>
      <View style={styles.controls}>
        <IconButton icon={SIDE < 0 ? "arrow-forward" : "arrow-back"} variant="plain" disabled={index === 0} accessibilityLabel={`${t("photos.moveEarlier")} (${n})`} onPress={() => onMove(index - 1)} />
        {/* An AI version can't be the cover: small thumbnails have no room for its label. */}
        <IconButton icon={photo.cover ? "star" : "star-outline"} variant="plain" selected={!!photo.cover} disabled={isEdited(photo)} accessibilityLabel={`${t("photos.makeCover")} (${n})`} onPress={onCover} />
        <IconButton icon={SIDE < 0 ? "arrow-back" : "arrow-forward"} variant="plain" disabled={index === count - 1} accessibilityLabel={`${t("photos.moveLater")} (${n})`} onPress={() => onMove(index + 1)} />
      </View>
      {extra}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  tile: { position: "absolute" },
  tileDragging: { zIndex: 10, opacity: 0.9 },
  photo: { borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.bgSecondary },
  photoTarget: { borderWidth: 3, borderColor: colors.primary },
  cover: { position: "absolute", top: spacing.sm, start: spacing.sm },
  edited: { start: spacing.sm, bottom: spacing.sm },
  remove: { position: "absolute", top: spacing.sm, end: spacing.sm, ...shadow.float },
  caption: { ...typography.micro, height: CAPTION, paddingTop: 4, color: colors.textSecondary },
  controls: { height: CONTROLS, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  add: { position: "absolute", borderRadius: radius.md, borderWidth: 1, borderColor: colors.text, borderStyle: "dashed", alignItems: "center", justifyContent: "center", backgroundColor: colors.white },
  addText: { ...typography.smallMedium, color: colors.text, marginTop: spacing.xs },
});
