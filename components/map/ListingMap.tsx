import { useState } from "react";
import { Modal, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, radius, shadow, spacing, typography } from "../../constants/theme";
import type { GeoPoint } from "../../lib/geo/distance";
import type { NearbyPlace } from "../../lib/geo/places";
import { useT } from "../../lib/i18n/native";
import { IconButton } from "../ui/IconButton";
import { AreaMap } from "./AreaMap";
import { PlacePanel } from "./PlacePanel";

export interface ListingMapProps {
  center: GeoPoint;
  /** Radius of the "approximate area" circle in metres. */
  radiusMeters?: number;
  places?: NearbyPlace[];
  height?: number;
  /** Heading of the full-screen map, e.g. the area's name. */
  label?: string;
  /** False only when `center` is the home's confirmed position. Distances then drop their "about". */
  approximate?: boolean;
}

/** From this width the panel stands beside the map; below it, the panel sits under it. */
const SIDE_PANEL_WIDTH = 768;

/**
 * The map on a listing page. Tapping a nearby place, or the enlarge button, opens it full
 * screen, where the place's name, category and distance show next to the map.
 */
export function ListingMap({ center, radiusMeters = 450, places = [], height = 240, label, approximate = true }: ListingMapProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<NearbyPlace | null>(null);

  function show(place: NearbyPlace | null) {
    setSelected(place);
    setOpen(true);
  }

  return (
    <View style={[styles.frame, { height }]}>
      <AreaMap center={center} radiusMeters={radiusMeters} places={places} selectedId={null} onPressPlace={show} inline />
      {approximate ? <AreaBadge /> : null}
      <IconButton icon="expand" size={44} variant="overlay" accessibilityLabel={t("map.enlarge")} onPress={() => show(null)} style={styles.enlarge} />

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        {/* A modal is its own window: it needs its own safe-area measurements. */}
        <SafeAreaProvider>
          <LargeMap
            center={center}
            radiusMeters={radiusMeters}
            places={places}
            label={label}
            approximate={approximate}
            selected={selected}
            onSelect={setSelected}
            onClose={() => setOpen(false)}
          />
        </SafeAreaProvider>
      </Modal>
    </View>
  );
}

function AreaBadge() {
  const t = useT();
  return (
    <View style={styles.badge} pointerEvents="none">
      <Text style={styles.badgeText}>{t("map.approximateArea")}</Text>
    </View>
  );
}

interface LargeMapProps extends Required<Pick<ListingMapProps, "center" | "radiusMeters" | "places" | "approximate">> {
  label?: string;
  selected: NearbyPlace | null;
  onSelect: (place: NearbyPlace | null) => void;
  onClose: () => void;
}

function LargeMap({ center, radiusMeters, places, label, approximate, selected, onSelect, onClose }: LargeMapProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const beside = width >= SIDE_PANEL_WIDTH;

  return (
    <View style={[styles.full, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <IconButton icon="close" size={44} variant="plain" accessibilityLabel={t("map.close")} onPress={onClose} />
        <Text style={styles.title} numberOfLines={1} accessibilityRole="header">{label ?? t("map.title")}</Text>
        <View style={{ width: 44 }} />
      </View>
      <View style={[styles.body, beside && { flexDirection: "row" }]}>
        <View style={styles.map}>
          <AreaMap center={center} radiusMeters={radiusMeters} places={places} selectedId={selected?.id ?? null} onPressPlace={onSelect} onPressMap={() => onSelect(null)} />
          {approximate ? <AreaBadge /> : null}
        </View>
        <View style={beside ? styles.side : [styles.sheet, { maxHeight: height * 0.38, paddingBottom: insets.bottom }]}>
          <PlacePanel places={places} selected={selected} onSelect={onSelect} approximate={approximate} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: "100%", borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.bgSecondary },
  badge: {
    position: "absolute", top: spacing.sm, start: spacing.sm, backgroundColor: colors.white,
    borderRadius: radius.pill, paddingVertical: 4, paddingHorizontal: spacing.sm + 2,
  },
  badgeText: { ...typography.microBold, color: colors.text },
  enlarge: { position: "absolute", top: spacing.sm, end: spacing.sm },
  full: { flex: 1, backgroundColor: colors.white },
  header: { height: 56, flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.sm },
  title: { ...typography.h4, color: colors.text, flex: 1, textAlign: "center" },
  body: { flex: 1 },
  map: { flex: 1 },
  side: { width: 340, borderStartWidth: 1, borderStartColor: colors.divider },
  sheet: { backgroundColor: colors.white, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, marginTop: -radius.lg, ...shadow.bar },
});
