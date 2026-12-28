import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, layout, radius, shadow, spacing, typography } from "../../constants/theme";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Divider } from "../../components/ui/Divider";
import { useT } from "../../lib/i18n/native";
import { useFormat } from "../../lib/i18n/useFormat";

const steps = ["assistant.step1", "assistant.step2", "assistant.step3", "assistant.step4"];

/** Center tab, Airbnb "Trips"-style page: large title, hero card and numbered steps. */
export default function AiHubScreen() {
  const t = useT();
  const format = useFormat();
  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{t("assistant.title")}</Text>

        <View style={styles.hero}>
          <View style={styles.heroBody}>
            <Text style={styles.heroTitle}>{t("assistant.hero")}</Text>
            <Text style={styles.heroText}>
              {t("assistant.hero.body")}
            </Text>
            <Button label={t("assistant.upload")} icon="camera-outline" style={{ marginTop: spacing.lg }} onPress={() => router.push("/create-listing")} />
          </View>
        </View>

        <Divider />

        <Text style={styles.sectionTitle}>{t("assistant.steps")}</Text>
        {steps.map((s, i) => (
          <View key={s} style={[styles.step, i === steps.length - 1 && { borderBottomWidth: 0 }]}>
            <Text style={styles.stepNumber}>{format.number(i + 1)}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.stepTitle}>{t(s)}</Text>
              <Text style={styles.stepBody}>{t(`${s}.body`)}</Text>
            </View>
          </View>
        ))}

        <Divider />

        <Card variant="flat" style={{ marginTop: spacing.xl }}>
          <View style={styles.noteRow}>
            <Ionicons name="information-circle-outline" size={22} color={colors.text} />
            <Text style={styles.noteTitle}>{t("assistant.limits")}</Text>
          </View>
          <Text style={styles.noteBody}>
            {t("assistant.limits.body")}
          </Text>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.xxl + layout.tabBarHeight },
  title: { ...typography.display, color: colors.text, marginBottom: spacing.lg },
  hero: { backgroundColor: colors.white, borderRadius: radius.lg, overflow: "hidden", ...shadow.card },
  heroBody: { padding: spacing.lg },
  heroTitle: { ...typography.h2, color: colors.text },
  heroText: { ...typography.body, color: colors.textSecondary, marginTop: spacing.sm },
  sectionTitle: { ...typography.h2, color: colors.text, marginBottom: spacing.md },
  step: { flexDirection: "row", gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  stepNumber: { ...typography.h3, color: colors.text, width: 24 },
  stepTitle: { ...typography.bodyBold, color: colors.text },
  stepBody: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  noteRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.sm },
  noteTitle: { ...typography.bodyBold, color: colors.text },
  noteBody: { ...typography.small, color: colors.textSecondary },
});
