import { Modal, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, shadow, spacing, typography } from "../../constants/theme";
import { DISTANCE_CHOICES_KM, formatDistance, type NearbyCategory, type NearbyCriterion } from "../../lib/geo/nearby";
import { useLocale, useT } from "../../lib/i18n/native";
import { useDiscovery } from "../../lib/store/discovery";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { ScreenHeader } from "../ui/ScreenHeader";
import { inOrder, SURROUNDING_KINDS } from "./surroundingKinds";

const NONE: NearbyCriterion[] = [];

/**
 * Search by surroundings: what has to be near a home, and how near. A home has to meet all of
 * them. The switch at the top turns the whole mode on and off and keeps the choices.
 */
export function SurroundingsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useT();
  const { locale } = useLocale();
  const on = useDiscovery((s) => s.criteria.surroundings?.on ?? false);
  const criteria = useDiscovery((s) => s.criteria.surroundings?.criteria ?? NONE);
  const setCriteria = useDiscovery((s) => s.setCriteria);

  const save = (next: NearbyCriterion[], nextOn: boolean) => setCriteria({ surroundings: { on: nextOn && next.length > 0, criteria: inOrder(next) } });
  const without = (category: NearbyCategory) => criteria.filter((c) => c.category !== category);
  // Choosing something is asking for it, so it switches the mode on; the last one removed switches it off.
  const toggle = (category: NearbyCategory, km: number) =>
    criteria.some((c) => c.category === category) ? save(without(category), on) : save([...criteria, { category, maxKm: km }], true);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <ScreenHeader title={t("around.title")} leading="close" onLeading={onClose} />
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.intro}>{t("around.intro")}</Text>
          <View style={styles.mode}>
            <Text style={styles.modeLabel}>{t("around.switch")}</Text>
            <Switch
              value={on}
              disabled={criteria.length === 0}
              onValueChange={(value) => save(criteria, value)}
              accessibilityLabel={t("around.switch")}
              trackColor={{ true: colors.primary, false: colors.border }}
              thumbColor={colors.white}
            />
          </View>

          {SURROUNDING_KINDS.map((kind) => {
            const chosen = criteria.find((c) => c.category === kind.category);
            return (
              <View key={kind.category} style={[styles.kind, chosen && styles.kindOn]}>
                <View style={styles.kindHead}>
                  <Ionicons name={kind.icon} size={22} color={chosen ? colors.primaryDark : colors.text} />
                  <Text style={styles.kindName}>{t(`around.${kind.category}`)}</Text>
                  <Switch
                    value={!!chosen}
                    onValueChange={() => toggle(kind.category, kind.km)}
                    accessibilityLabel={t(`around.${kind.category}`)}
                    trackColor={{ true: colors.primary, false: colors.border }}
                    thumbColor={colors.white}
                  />
                </View>
                {chosen ? (
                  <View style={styles.distances}>
                    {DISTANCE_CHOICES_KM.map((km) => (
                      <Chip
                        key={km}
                        label={t("around.within", { d: formatDistance(km, locale) })}
                        active={chosen.maxKm === km}
                        onPress={() => save([...without(kind.category), { category: kind.category, maxKm: km }], on)}
                      />
                    ))}
                  </View>
                ) : null}
              </View>
            );
          })}
          <Text style={styles.note}>{t("around.measured")}</Text>
        </ScrollView>
        <View style={styles.footer}>
          <Button label={t("around.clear")} variant="link" disabled={criteria.length === 0} onPress={() => save([], false)} />
          <Button label={t("around.show")} onPress={onClose} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.white },
  content: { padding: spacing.lg, gap: spacing.md },
  intro: { ...typography.body, color: colors.textSecondary },
  mode: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  modeLabel: { ...typography.bodyBold, color: colors.text, flex: 1 },
  kind: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md },
  kindOn: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  kindHead: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  kindName: { ...typography.bodyMedium, color: colors.text, flex: 1 },
  distances: { flexDirection: "row", flexWrap: "wrap", marginTop: spacing.md, marginBottom: -spacing.sm },
  note: { ...typography.micro, color: colors.textSecondary },
  footer: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    borderTopWidth: 1, borderTopColor: colors.divider, backgroundColor: colors.white, ...shadow.bar,
  },
});
