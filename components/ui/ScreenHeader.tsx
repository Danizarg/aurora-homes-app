import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { colors, spacing, typography } from "../../constants/theme";
import { useT } from "../../lib/i18n/native";
import { arrowIcon } from "./Arrow";
import { PressableScale } from "./PressableScale";

interface ScreenHeaderProps {
  /** Centered title (Airbnb modal / pushed-screen header). Omit for a bare back row. */
  title?: string;
  /** "back" renders a chevron, "close" an X. */
  leading?: "back" | "close" | "none";
  onLeading?: () => void;
  right?: React.ReactNode;
  /** Draw the hairline under the header. */
  border?: boolean;
}

export function ScreenHeader({ title, leading = "back", onLeading, right, border = !!title }: ScreenHeaderProps) {
  const t = useT();
  const icon = leading === "close" ? "close" : arrowIcon("back");
  return (
    <View style={[styles.row, border && styles.border]}>
      <View style={[styles.side, styles.start]}>
        {leading !== "none" ? (
          // Squeezes under the finger like every other icon button, so leaving a screen answers the tap at once.
          <PressableScale
            onPress={onLeading ?? (() => router.back())}
            hitSlop={10}
            pressedScale={0.88}
            accessibilityRole="button"
            accessibilityLabel={t(leading === "close" ? "common.close" : "common.back")}
            style={styles.iconButton}
          >
            <Ionicons name={icon} size={leading === "close" ? 22 : 24} color={colors.text} />
          </PressableScale>
        ) : null}
      </View>
      {title ? <Text style={styles.title} numberOfLines={1} accessibilityRole="header">{title}</Text> : null}
      <View style={[styles.side, styles.end]}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    backgroundColor: colors.white,
  },
  border: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  // The two sides split what the title leaves, so the title stays centred,
  // and each is at least an icon wide. A fixed 48pt here clipped anything
  // wider than an icon, such as the owner dashboard's "Add listing".
  side: { flex: 1, minWidth: 48, flexDirection: "row", alignItems: "center" },
  start: { justifyContent: "flex-start" },
  end: { justifyContent: "flex-end" },
  iconButton: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  title: { flexShrink: 1, textAlign: "center", ...typography.h4, color: colors.text },
});
