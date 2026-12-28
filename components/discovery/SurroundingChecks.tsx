import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, typography } from "../../constants/theme";
import { formatDistance, type CriterionResult } from "../../lib/geo/nearby";
import { useLocale, useT } from "../../lib/i18n/native";

/**
 * Per home: each thing asked for, whether it is there, and the nearest one with its
 * straight-line distance. What could not be looked up says so, and never "none nearby".
 */
export function SurroundingChecks({ results, compact }: { results: CriterionResult[]; compact?: boolean }) {
  const t = useT();
  const { locale } = useLocale();
  return (
    <View style={compact ? styles.compact : styles.list}>
      {results.map((r) => {
        const kind = t(`around.${r.category}`);
        const text =
          r.met === null
            ? t("around.result.unknown", { kind })
            : r.nearest
              ? t("around.result.nearest", { kind, name: r.nearest.name || t("around.unnamed"), d: formatDistance(r.nearest.km, locale) })
              : t("around.result.none", { kind, d: formatDistance(r.maxKm, locale) });
        return (
          <View key={r.category} style={styles.row}>
            <Ionicons
              name={r.met === null ? "help-circle-outline" : r.met ? "checkmark-circle" : "close-circle"}
              size={15}
              color={r.met === null ? colors.textSecondary : r.met ? colors.success : colors.error}
            />
            <Text style={styles.text} numberOfLines={compact ? 1 : 2}>{text}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 4, marginTop: -spacing.lg, marginBottom: spacing.lg },
  compact: { gap: 2, marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  text: { ...typography.micro, color: colors.text, flexShrink: 1 },
});
