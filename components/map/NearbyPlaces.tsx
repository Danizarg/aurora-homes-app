import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "../../constants/theme";
import { Arrow } from "../ui/Arrow";
import { Chip } from "../ui/Chip";
import { SkeletonRow } from "../ui/Skeleton";
import { placeIcon } from "./placeIcons";
import { nearestAirport } from "../../lib/geo/airports";
import { driveMinutes, type GeoPoint } from "../../lib/geo/distance";
import { formatDistance } from "../../lib/geo/nearby";
import { nearby } from "../../lib/geo/around";
import { fetchNearbyPlaces, PLACE_CATEGORIES, type NearbyPlace, type PlaceCategory } from "../../lib/geo/places";
import { useLocale, useT } from "../../lib/i18n/native";
import { openUrl, showOnMapUrl } from "../../lib/geo/travel";
import { categoryName, distanceText, placeName, timeText } from "./placeText";
import { useFormat } from "../../lib/i18n/useFormat";

interface NearbyPlacesProps {
  center: GeoPoint;
  onPlaces?: (places: NearbyPlace[]) => void;
  /** False only when `center` is the home's confirmed position. */
  approximate?: boolean;
}

type Filter = PlaceCategory | "all";

/**
 * Airbnb's "Getting around" made concrete: supermarkets, shops, cafés,
 * pharmacies, transport, beaches and the nearest airport around the area,
 * with straight-line distances. Data from OpenStreetMap; the airport is computed.
 */
export function NearbyPlaces({ center, onPlaces, approximate = true }: NearbyPlacesProps) {
  const t = useT();
  const { locale } = useLocale();
  const format = useFormat();
  const [filter, setFilter] = useState<Filter>("all");
  const [attempt, setAttempt] = useState(0);
  const requestKey = `${center.lat},${center.lng},${attempt}`;
  const [result, setResult] = useState<{ key: string; places: NearbyPlace[] | null; unchecked: PlaceCategory[]; failed: boolean }>({ key: "", places: null, unchecked: [], failed: false });

  useEffect(() => {
    let cancelled = false;
    fetchNearbyPlaces(center)
      .then(({ places, unchecked }) => {
        if (cancelled) return;
        setResult({ key: requestKey, places, unchecked, failed: false });
        onPlaces?.(places);
      })
      .catch(() => !cancelled && setResult({ key: requestKey, places: null, unchecked: [], failed: true }));
    return () => {
      cancelled = true;
    };
    // onPlaces is a stable callback from the parent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  const loaded = result.key === requestKey;
  const places = loaded ? result.places : null;
  const failed = loaded && result.failed;
  const unchecked = loaded ? result.unchecked : [];
  const retry = () => {
    nearby.retry();
    setAttempt((n) => n + 1);
  };

  const airport = useMemo(() => nearestAirport(center), [center]);
  const categories = useMemo(() => {
    const present = new Set<PlaceCategory>();
    for (const p of places ?? []) present.add(p.category);
    return PLACE_CATEGORIES.filter((c) => present.has(c));
  }, [places]);
  const visible = (places ?? []).filter((p) => filter === "all" || p.category === filter).slice(0, filter === "all" ? 10 : 12);

  return (
    <View>
      <Row
        icon="airplane-outline"
        title={`${airport.airport.name} (${airport.airport.iata})`}
        body={t("travel.airport", { d: formatDistance(airport.km, locale), time: timeText(t, format, driveMinutes(airport.km)) })}
        onPress={() => openUrl(showOnMapUrl(airport.airport, airport.airport.name))}
      />

      {places === null && !failed ? (
        <View>
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
        </View>
      ) : null}

      {failed || unchecked.length > 0 ? (
        <View style={styles.loading} accessibilityRole="alert">
          <Ionicons name="cloud-offline-outline" size={18} color={colors.textSecondary} />
          <Text style={styles.loadingText}>{failed ? t("nearby.failed") : t("nearby.unchecked", { what: unchecked.map((c) => categoryName(t, c)).join(", ") })}</Text>
          <Pressable onPress={retry} accessibilityRole="button" hitSlop={10}>
            <Text style={styles.retry}>{t("results.unchecked.retry")}</Text>
          </Pressable>
        </View>
      ) : null}

      {places && places.length > 0 ? (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips} contentContainerStyle={{ paddingEnd: spacing.lg }}>
            <Chip label={t("nearby.all")} active={filter === "all"} onPress={() => setFilter("all")} />
            {categories.map((c) => (
              <Chip key={c} label={categoryName(t, c)} icon={placeIcon[c]} active={filter === c} onPress={() => setFilter(c)} />
            ))}
          </ScrollView>
          {visible.map((p) => (
            <Row
              key={p.id}
              icon={placeIcon[p.category]}
              title={placeName(t, p)}
              body={distanceText(t, locale, p, approximate)}
              onPress={() => openUrl(showOnMapUrl(p.point, placeName(t, p)))}
            />
          ))}
        </>
      ) : null}

      {places && places.length === 0 && unchecked.length === 0 ? (
        <Text style={styles.loadingText}>{t("place.none")}</Text>
      ) : null}
    </View>
  );
}

function Row({ icon, title, body, onPress }: { icon: keyof typeof Ionicons.glyphMap; title: string; body: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
      <View style={styles.iconWrap}>
        <Ionicons name={icon} size={20} color={colors.text} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
        <Text style={styles.rowBody}>{body}</Text>
      </View>
      <Arrow size={16} color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm + 2 },
  iconWrap: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.bgSecondary, alignItems: "center", justifyContent: "center" },
  rowTitle: { ...typography.bodyMedium, color: colors.text },
  rowBody: { ...typography.small, color: colors.textSecondary, marginTop: 1 },
  chips: { marginTop: spacing.sm, marginBottom: spacing.xs, marginHorizontal: -spacing.lg, paddingStart: spacing.lg },
  loading: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.md },
  loadingText: { ...typography.small, color: colors.textSecondary, flex: 1 },
  retry: { ...typography.smallBold, color: colors.primaryDark, textDecorationLine: "underline" },
});
