import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { router } from "expo-router";
import { colors, radius, shadow, spacing, typography } from "../../constants/theme";
import { PressableScale } from "../ui/PressableScale";
import { haptic } from "../../lib/ui/haptics";
import { useDiscovery, type ViewMode } from "../../lib/store/discovery";
import { useT } from "../../lib/i18n/native";
import { useFormat } from "../../lib/i18n/useFormat";

interface DiscoveryBarProps {
  filterCount: number;
  onOpenFilters: () => void;
  onOpenIntent: () => void;
  onOpenSurroundings: () => void;
  /** Look up again what couldn't be checked. */
  onRetryChecks: () => void;
}

/**
 * The floating header over the map: destination pill (opens the search
 * sheet), a compact intent chip, the filter button, the Map / List toggle and
 * the way into searching by surroundings. Translucent so the map reads through it.
 */
export function DiscoveryBar({ filterCount, onOpenFilters, onOpenIntent, onOpenSurroundings, onRetryChecks }: DiscoveryBarProps) {
  const t = useT();
  const format = useFormat();
  const around = useDiscovery((s) => (s.criteria.surroundings?.on ? s.criteria.surroundings.criteria.length : 0));
  const target = useDiscovery((s) => s.criteria.target);
  const intent = useDiscovery((s) => s.intent);
  const viewMode = useDiscovery((s) => s.viewMode);
  const setViewMode = useDiscovery((s) => s.setViewMode);
  const unchecked = useDiscovery((s) => s.result?.unchecked ?? 0);
  // Homes whose surroundings couldn't be checked are on the map and in the list, but aren't matches.
  const count = useDiscovery((s) => (s.result ? s.result.items.length - (s.result.unchecked ?? 0) : null));
  const searching = useDiscovery((s) => s.searching);

  const intentName = intent && intent !== "list" ? t(`bar.intent.${intent}`) : null;

  function toggle(mode: ViewMode) {
    if (mode === viewMode) return;
    haptic.select();
    setViewMode(mode);
  }

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <View style={styles.row}>
        <PressableScale pressedScale={0.98} style={styles.pill} onPress={() => router.push("/search-modal")}>
          <BlurView tint="light" intensity={40} experimentalBlurMethod="dimezisBlurView" style={StyleSheet.absoluteFill} />
          <View style={styles.pillTint} />
          <Ionicons name="search" size={18} color={colors.text} />
          <View style={{ flex: 1, marginStart: spacing.sm + 2 }}>
            <Text style={styles.pillTitle} numberOfLines={1}>{target ? target.label.split(",")[0] : t("bar.whereTo")}</Text>
            <Text style={styles.pillSub} numberOfLines={1}>
              {intentName ?? t("bar.any")}
              {" · "}
              {searching && count === null ? t("results.searching") : count === null ? t("bar.tapToSearch") : format.count("count.homes", count)}
            </Text>
          </View>
          <PressableScale pressedScale={0.9} onPress={onOpenIntent} hitSlop={6} style={styles.intentChip}>
            <Text style={styles.intentText}>{intentName ?? t("bar.intent")}</Text>
            <Ionicons name="chevron-down" size={12} color={colors.text} />
          </PressableScale>
        </PressableScale>

        <PressableScale pressedScale={0.9} onPress={onOpenFilters} accessibilityRole="button" accessibilityLabel={t("bar.filters")} style={styles.round}>
          <Ionicons name="options-outline" size={20} color={colors.text} />
          {filterCount > 0 ? (
            <View style={styles.badge}><Text style={styles.badgeText}>{format.number(filterCount)}</Text></View>
          ) : null}
        </PressableScale>
      </View>

      <View style={styles.toggleRow}>
        <View style={styles.toggle}>
          {(["map", "list"] as ViewMode[]).map((mode) => (
            <PressableScale key={mode} pressedScale={0.95} onPress={() => toggle(mode)} accessibilityRole="button" accessibilityState={{ selected: viewMode === mode }} style={[styles.toggleItem, viewMode === mode && styles.toggleItemActive]}>
              <Ionicons name={mode === "map" ? "map-outline" : "list-outline"} size={14} color={viewMode === mode ? colors.white : colors.text} />
              <Text style={[styles.toggleText, viewMode === mode && styles.toggleTextActive]}>{t(mode === "map" ? "bar.map" : "bar.list")}</Text>
            </PressableScale>
          ))}
        </View>
        <PressableScale
          pressedScale={0.95}
          onPress={onOpenSurroundings}
          accessibilityRole="button"
          accessibilityState={{ selected: around > 0 }}
          style={[styles.around, around > 0 && styles.aroundActive]}
        >
          <Ionicons name="walk-outline" size={15} color={around > 0 ? colors.white : colors.text} />
          <Text style={[styles.toggleText, around > 0 && styles.toggleTextActive]}>{around > 0 ? t("bar.around.on", { n: format.number(around) }) : t("bar.around")}</Text>
        </PressableScale>
      </View>

      {/* The list says this next to the homes it is about; the map has nowhere else to say it. */}
      {viewMode === "map" && unchecked > 0 && !searching ? (
        <View style={styles.unchecked} accessibilityRole="alert">
          <Ionicons name="help-circle-outline" size={15} color={colors.textSecondary} />
          <Text style={styles.toggleText}>{t("results.unchecked.title", { n: format.number(unchecked) })}</Text>
          <PressableScale onPress={onRetryChecks} accessibilityRole="button" hitSlop={12}>
            <Text style={styles.retry}>{t("results.unchecked.retry")}</Text>
          </PressableScale>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, top: 0, paddingHorizontal: spacing.md },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  pill: {
    flex: 1, height: 56, flexDirection: "row", alignItems: "center", paddingStart: spacing.md + 2, paddingEnd: spacing.sm,
    borderRadius: radius.pill, overflow: "hidden", ...shadow.search,
  },
  pillTint: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(255,255,255,0.82)" },
  pillTitle: { ...typography.smallBold, color: colors.text },
  pillSub: { ...typography.micro, color: colors.textSecondary, marginTop: 1 },
  intentChip: { flexDirection: "row", alignItems: "center", gap: 2, backgroundColor: colors.bgSecondary, borderRadius: radius.pill, paddingVertical: 6, paddingHorizontal: 10 },
  intentText: { ...typography.microBold, color: colors.text },
  round: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.white, alignItems: "center", justifyContent: "center", ...shadow.search },
  badge: { position: "absolute", top: -2, end: -2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  badgeText: { color: colors.white, fontSize: 10, fontWeight: "700" },
  toggleRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: spacing.sm, marginTop: spacing.sm },
  around: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.white, ...shadow.float },
  aroundActive: { backgroundColor: colors.primary },
  toggle: { flexDirection: "row", backgroundColor: colors.white, borderRadius: radius.pill, padding: 3, ...shadow.float },
  toggleItem: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 7, paddingHorizontal: 14, borderRadius: radius.pill },
  unchecked: { alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, marginTop: spacing.sm, minHeight: 32, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.white, ...shadow.float },
  retry: { ...typography.microBold, color: colors.primaryDark, textDecorationLine: "underline" },
  toggleItemActive: { backgroundColor: colors.primary },
  toggleText: { ...typography.microBold, color: colors.text },
  toggleTextActive: { color: colors.white },
});
