import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, typography } from "../../constants/theme";
import { useT } from "../../lib/i18n/native";
import { Button } from "./Button";

interface ErrorStateProps {
  title?: string;
  subtitle?: string;
  /** Omit when there is nothing to retry; the state then only explains. */
  onRetry?: () => void;
  retryLabel?: string;
}

/**
 * The failure counterpart to EmptyState, laid out the same way so a screen
 * can swap one for the other: left-aligned heading, grey body, dark button.
 * Use it wherever a load can fail, instead of leaving the screen blank.
 */
export function ErrorState({
  title,
  subtitle,
  onRetry,
  retryLabel,
}: ErrorStateProps) {
  const t = useT();
  return (
    <View style={styles.wrap} accessibilityRole="alert">
      <Ionicons name="cloud-offline-outline" size={32} color={colors.text} style={{ marginBottom: spacing.md }} />
      <Text style={styles.title}>{title ?? t("app.somethingWrong")}</Text>
      <Text style={styles.subtitle}>{subtitle ?? t("app.checkConnection")}</Text>
      {onRetry ? (
        <Button label={retryLabel ?? t("common.retry")} variant="dark" onPress={onRetry} style={{ alignSelf: "flex-start", marginTop: spacing.lg }} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: spacing.xl },
  title: { ...typography.h2, color: colors.text },
  subtitle: { ...typography.body, color: colors.textSecondary, marginTop: spacing.sm },
});
