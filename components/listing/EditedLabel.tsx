import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { colors, radius, spacing, typography } from "../../constants/theme";
import { useT } from "../../lib/i18n/native";
import { isEdited } from "../../lib/listings/photoSort";

/** "Virtually staged" or "AI-redesigned", on every image changed with AI. Draws nothing on an ordinary photo. */
export function EditedLabel({ kind, style }: { kind?: string | null; style?: StyleProp<ViewStyle> }) {
  const t = useT();
  if (!isEdited({ kind })) return null;
  return (
    <View pointerEvents="none" style={[styles.label, style]}>
      <Text style={styles.text}>{t(kind === "virtually_staged" ? "gallery.virtuallyStaged" : "gallery.aiRedesigned")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { position: "absolute", start: spacing.md, bottom: spacing.md, backgroundColor: colors.overlayPill, borderRadius: radius.xs, paddingVertical: 4, paddingHorizontal: spacing.sm },
  text: { ...typography.microBold, color: colors.white },
});
