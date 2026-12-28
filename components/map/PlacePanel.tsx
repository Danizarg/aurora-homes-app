import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "../../constants/theme";
import type { NearbyPlace } from "../../lib/geo/places";
import { openUrl, showOnMapUrl } from "../../lib/geo/travel";
import { useLocale, useT } from "../../lib/i18n/native";
import { IconButton } from "../ui/IconButton";
import { placeIcon } from "./placeIcons";
import { categoryName, distanceText, placeName, type DistanceKind } from "./placeText";

interface PlacePanelProps {
  places: NearbyPlace[];
  selected: NearbyPlace | null;
  onSelect: (place: NearbyPlace | null) => void;
  /** The home's own position is only approximate, so the distances are too. */
  approximate: boolean;
  distanceKind?: DistanceKind;
}

/** Next to (or under) the large map: the chosen place in full, or the list to choose from. */
export function PlacePanel({ places, selected, onSelect, approximate, distanceKind = "straight" }: PlacePanelProps) {
  const t = useT();
  const { locale } = useLocale();

  if (selected) {
    return (
      <View style={styles.detail}>
        <View style={styles.head}>
          <View style={styles.icon}><Ionicons name={placeIcon[selected.category]} size={22} color={colors.primaryDark} /></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name} accessibilityRole="header">{placeName(t, selected)}</Text>
            <Text style={styles.category}>{categoryName(t, selected.category)}</Text>
          </View>
          <IconButton icon="close" accessibilityLabel={t("place.back")} onPress={() => onSelect(null)} />
        </View>
        <Text style={styles.distance}>{distanceText(t, locale, selected, approximate, distanceKind)}</Text>
        {approximate ? <Text style={styles.note}>{t("distance.approximateNote")}</Text> : null}
        <Pressable onPress={() => void openUrl(showOnMapUrl(selected.point, placeName(t, selected)))} accessibilityRole="link" hitSlop={8} style={styles.link}>
          <Text style={styles.linkText}>{t("place.openInMaps")}</Text>
          <Ionicons name="open-outline" size={14} color={colors.primaryDark} />
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.list}>
      <Text style={styles.title} accessibilityRole="header">{t("place.nearby")}</Text>
      {places.length === 0 ? <Text style={styles.note}>{t("place.none")}</Text> : null}
      {places.map((p) => (
        <Pressable key={p.id} onPress={() => onSelect(p)} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
          <Ionicons name={placeIcon[p.category]} size={18} color={colors.primaryDark} />
          <View style={{ flex: 1 }}>
            <Text style={styles.rowName}>{placeName(t, p)}</Text>
            <Text style={styles.rowMeta}>{distanceText(t, locale, p, approximate, distanceKind)}</Text>
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  detail: { padding: spacing.lg, gap: spacing.sm },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  icon: { width: 44, height: 44, borderRadius: radius.sm, backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center" },
  name: { ...typography.h3, color: colors.text },
  category: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  distance: { ...typography.bodyBold, color: colors.text },
  note: { ...typography.micro, color: colors.textSecondary },
  link: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 28 },
  linkText: { ...typography.smallBold, color: colors.primaryDark, textDecorationLine: "underline" },
  list: { padding: spacing.lg, paddingBottom: spacing.xl },
  title: { ...typography.h3, color: colors.text, marginBottom: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm + 2, paddingHorizontal: spacing.sm, marginHorizontal: -spacing.sm, borderRadius: radius.sm },
  rowPressed: { backgroundColor: colors.primaryTint },
  rowName: { ...typography.smallMedium, color: colors.text },
  rowMeta: { ...typography.micro, color: colors.textSecondary, marginTop: 2 },
});
