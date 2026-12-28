import { createElement, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, shadow, spacing } from "../../constants/theme";
import type { GeoPoint } from "../../lib/geo/distance";
import { useT } from "../../lib/i18n/native";
import { fromPixel, MAX_ZOOM, metresToPixels, MIN_ZOOM, TILE, tilesFor, toPixel } from "../../lib/map/mercator";
import { PressableScale } from "../ui/PressableScale";

export interface TileMarker {
  key: string;
  point: GeoPoint;
  zIndex: number;
  label: string;
  onPress: () => void;
  /** "bottom": the bottom centre of `node` is the place (pins with a pointer). "middle": its centre is. */
  anchor: "bottom" | "middle";
  node: ReactNode;
}

export interface TileView {
  center: GeoPoint;
  zoom: number;
}

interface TileMapProps {
  view: TileView;
  onChange: (view: TileView) => void;
  /** The map's own size in pixels, once known and whenever it changes. */
  onSize?: (size: { width: number; height: number }) => void;
  markers: TileMarker[];
  /** The approximate-area circle. */
  area?: { center: GeoPoint; radiusMeters: number };
  onPressMap?: () => void;
  /** Inside a scrolling page: no dragging, wheel or zoom buttons, so the page keeps scrolling. */
  fixed?: boolean;
}

/** Less movement than this is a tap, not a drag. */
const DRAG_PX = 4;

/**
 * Web only: react-native-maps has no web renderer, and an embedded map can't hold our markers.
 * This draws OpenStreetMap's own tiles with markers on top: drag, wheel and zoom buttons.
 * The tile server is a free community service, meant for light use.
 */
export function TileMap({ view, onChange, onSize, markers, area, onPressMap, fixed = false }: TileMapProps) {
  const t = useT();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const box = useRef<HTMLDivElement | null>(null);

  // While dragging only the offset moves; the view itself changes once, on letting go.
  const middle = toPixel(view.center, view.zoom);
  const center = offset.x || offset.y ? fromPixel({ x: middle.x - offset.x, y: middle.y - offset.y }, view.zoom) : view.center;
  const at = toPixel(center, view.zoom);
  const place = (p: GeoPoint) => {
    const px = toPixel(p, view.zoom);
    return { left: px.x - at.x + size.width / 2, top: px.y - at.y + size.height / 2 };
  };
  const tiles = useMemo(() => tilesFor(center, view.zoom, size.width, size.height), [center, view.zoom, size]);

  const zoomBy = (step: number) => {
    const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, view.zoom + step));
    if (zoom !== view.zoom) onChange({ center: view.center, zoom });
  };

  // React listens to the wheel passively, so the page would scroll along; this one may stop it.
  const wheel = useRef({ zoomBy, last: 0 });
  useEffect(() => {
    wheel.current.zoomBy = zoomBy;
  });
  useEffect(() => {
    const el = box.current;
    if (!el || fixed) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.timeStamp - wheel.current.last < 180 || Math.abs(e.deltaY) < 4) return;
      wheel.current.last = e.timeStamp;
      wheel.current.zoomBy(e.deltaY < 0 ? 1 : -1);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [fixed]);

  const handlers = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      dragged.current = false;
      if (fixed) return;
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const x = e.clientX - d.x;
      const y = e.clientY - d.y;
      if (!d.moved) {
        if (Math.hypot(x, y) < DRAG_PX) return;
        d.moved = dragged.current = true;
        // Only now: captured from the start, the map would swallow taps on markers.
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      setOffset({ x, y });
    },
    onPointerUp: () => {
      const d = drag.current;
      drag.current = null;
      if (!d?.moved) return;
      setOffset({ x: 0, y: 0 });
      onChange({ center, zoom: view.zoom });
    },
    onPointerCancel: () => {
      drag.current = null;
      setOffset({ x: 0, y: 0 });
    },
    // The browser also reports a click at the end of a drag.
    onClick: () => {
      if (!dragged.current) onPressMap?.();
    },
  };

  const radiusPx = area ? metresToPixels(area.radiusMeters, area.center.lat, view.zoom) : 0;

  return (
    <View
      style={styles.frame}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize({ width, height });
        onSize?.({ width, height });
      }}
    >
      {tiles.map((tile) =>
        createElement("img", {
          key: tile.key,
          src: `https://tile.openstreetmap.org/${view.zoom}/${tile.x}/${tile.y}.png`,
          alt: "",
          draggable: false,
          style: { position: "absolute", left: tile.left, top: tile.top, width: TILE, height: TILE, maxWidth: "none", userSelect: "none" },
        })
      )}
      {area ? (
        <View
          pointerEvents="none"
          style={[styles.area, { width: radiusPx * 2, height: radiusPx * 2, borderRadius: radiusPx, left: place(area.center).left - radiusPx, top: place(area.center).top - radiusPx }]}
        />
      ) : null}
      {createElement("div", { ref: box, ...handlers, style: { position: "absolute", inset: 0, cursor: fixed ? "pointer" : "grab", touchAction: fixed ? "auto" : "none" } })}
      {markers.map((m) =>
        // A plain box places the marker (its size isn't known here), and the marker inside is free to animate.
        createElement(
          "div",
          { key: m.key, style: { position: "absolute", ...place(m.point), zIndex: m.zIndex, transform: m.anchor === "bottom" ? "translate(-50%, -100%)" : "translate(-50%, -50%)" } },
          <PressableScale pressedScale={0.96} onPress={m.onPress} accessibilityRole="button" accessibilityLabel={m.label} style={m.anchor === "bottom" ? styles.pin : undefined}>
            {m.node}
          </PressableScale>
        )
      )}
      {fixed ? null : (
        <View style={styles.zoom}>
          <PressableScale onPress={() => zoomBy(1)} disabled={view.zoom >= MAX_ZOOM} accessibilityRole="button" accessibilityLabel={t("map.zoomIn")} style={styles.zoomButton}>
            <Ionicons name="add" size={20} color={colors.text} />
          </PressableScale>
          <PressableScale onPress={() => zoomBy(-1)} disabled={view.zoom <= MIN_ZOOM} accessibilityRole="button" accessibilityLabel={t("map.zoomOut")} style={styles.zoomButton}>
            <Ionicons name="remove" size={20} color={colors.text} />
          </PressableScale>
        </View>
      )}
      <Text style={styles.credit} onPress={() => void Linking.openURL("https://www.openstreetmap.org/copyright")}>© OpenStreetMap contributors</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, overflow: "hidden", backgroundColor: colors.bgTertiary },
  area: { position: "absolute", backgroundColor: colors.mapArea, borderWidth: 2, borderColor: colors.mapAreaLine },
  // Squeezed towards its tip, so the tip stays on the spot.
  pin: { transformOrigin: "bottom" },
  // Above every marker, the selected one included.
  zoom: { position: "absolute", end: spacing.md, bottom: 112, gap: spacing.sm, zIndex: 20_000 },
  zoomButton: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.white, alignItems: "center", justifyContent: "center", ...shadow.float },
  credit: { position: "absolute", left: 0, bottom: 0, zIndex: 20_000, fontSize: 11, lineHeight: 16, paddingHorizontal: 6, color: colors.text, backgroundColor: "rgba(255,255,255,0.85)" },
});
