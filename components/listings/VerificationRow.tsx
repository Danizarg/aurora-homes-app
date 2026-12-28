import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "../../constants/theme";
import { PressableScale } from "../ui/PressableScale";
import { useT } from "../../lib/i18n/native";
import { openUrl } from "../../lib/geo/travel";
import { verificationOnWeb } from "../../lib/listings/webLinks";
import type { CheckKind, VerificationStates } from "../../lib/supabase/listings";
import type { Listing } from "../../types";

interface VerificationRowProps {
  listing: Listing;
  /** Every home's checks; null when the database doesn't have them yet, undefined while unknown. */
  states: VerificationStates | null | undefined;
}

/**
 * Where a home's checks stand, one by one, and the way to the website, where the documents are
 * handled. The checks are separate: a passed identity is never shown as anything about ownership.
 */
export function VerificationRow({ listing, states }: VerificationRowProps) {
  const t = useT();
  if (states === null) {
    return (
      <View style={styles.box}>
        <Text style={styles.title}>{t("verify.title")}</Text>
        <Text style={styles.text}>{t("verify.unavailable")}</Text>
      </View>
    );
  }
  const kinds: CheckKind[] = listing.lister_type === "agent" ? ["identity", "ownership", "authorization"] : ["identity", "ownership"];
  return (
    <PressableScale pressedScale={0.98} accessibilityRole="link" accessibilityHint={t("verify.openWeb")} style={styles.box} onPress={() => void openUrl(verificationOnWeb(listing.id))}>
      <View style={styles.head}>
        <Text style={styles.title}>{t("verify.title")}</Text>
        <Ionicons name="open-outline" size={16} color={colors.text} />
      </View>
      {states
        ? kinds.map((kind) => {
            const status = states[listing.id]?.[kind] ?? "draft";
            return (
              <View key={kind} style={styles.check}>
                <Ionicons name={status === "passed" ? "checkmark-circle" : "ellipse-outline"} size={16} color={status === "passed" ? colors.success : colors.textSecondary} />
                <Text style={styles.text}>{`${t(`verify.${kind}`)}: ${t(`verify.status.${status}`)}`}</Text>
              </View>
            );
          })
        : null}
      <Text style={styles.note}>{t("verify.openWeb")}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, padding: spacing.md, marginBottom: spacing.md, gap: spacing.xs },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { ...typography.smallBold, color: colors.text },
  check: { flexDirection: "row", alignItems: "center", gap: 6 },
  text: { ...typography.small, color: colors.textSecondary, flexShrink: 1 },
  note: { ...typography.micro, color: colors.textSecondary },
});
