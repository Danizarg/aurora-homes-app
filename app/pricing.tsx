import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Button } from "../components/ui/Button";
import { colors, spacing, typography } from "../constants/theme";
import { Card } from "../components/ui/Card";
import { Divider } from "../components/ui/Divider";
import { ScreenHeader } from "../components/ui/ScreenHeader";
import { planInfo } from "../lib/billing/plans";
import { useT } from "../lib/i18n/native";
import { useFormat } from "../lib/i18n/useFormat";

/**
 * Pricing: searching and one live home are free, Zouza takes no transaction fees, and bigger plans
 * are sold on the Your plan screen with in-app purchase (App Store 3.1.1). Nothing here may point
 * at the website to buy.
 */
export default function PricingScreen() {
  const t = useT();
  const format = useFormat();
  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader leading="back" border={false} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{t("pricing.title")}</Text>
        <Text style={styles.subtitle}>{t("pricing.subtitle", { n: format.number(planInfo("free").photos) })}</Text>

        <View style={styles.plans}>
          <Card>
            <Text style={styles.planWho}>{t("pricing.seekers")}</Text>
            <Text style={styles.planPrice}>{t("pricing.free")}</Text>
            <Text style={styles.planBody}>{t("pricing.seekers.body")}</Text>
          </Card>
          <Card>
            <Text style={styles.planWho}>{t("pricing.owners")}</Text>
            <Text style={styles.planPrice}>{t("pricing.free")}</Text>
            <Text style={styles.planBody}>{t("pricing.owners.body")}</Text>
            <View style={{ marginTop: spacing.md }}>
              <Button label={t("pricing.seePlans")} variant="outline" size="sm" onPress={() => router.push("/plans")} />
            </View>
          </Card>
        </View>

        <Divider />

        <Text style={styles.sectionTitle}>{t("pricing.details")}</Text>
        <Text style={styles.sectionBody}>{t("pricing.example", { price: format.price(1200) })}</Text>
        <PriceRow label={t("pricing.rent")} value={format.price(1200)} />
        <PriceRow label={t("pricing.utilities")} value={format.price(150)} />
        <PriceRow label={t("pricing.deposit")} value={format.price(1200)} />
        <PriceRow label={t("pricing.fee")} value={format.price(0)} />
        <View style={styles.totalDivider} />
        <PriceRow label={t("pricing.total")} value={format.price(2550)} emphasize />
        <Text style={[styles.sectionBody, { marginTop: spacing.sm }]}>{t("pricing.where")}</Text>

        <Divider />

        <Card variant="flat">
          <Text style={styles.cardTitle}>{t("assistant.limits")}</Text>
          <Text style={styles.cardBody}>{t("pricing.limits.body")}</Text>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

function PriceRow({ label, value, emphasize }: { label: string; value: string; emphasize?: boolean }) {
  return (
    <View style={styles.priceRow}>
      <Text style={[styles.priceText, emphasize && styles.priceEmphasis]}>{label}</Text>
      <Text style={[styles.priceText, emphasize && styles.priceEmphasis]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  title: { ...typography.display, color: colors.text },
  subtitle: { ...typography.body, color: colors.textSecondary, marginTop: spacing.md, marginBottom: spacing.xl },
  plans: { gap: spacing.md },
  planWho: { ...typography.smallBold, color: colors.textSecondary, textTransform: "uppercase", letterSpacing: 0.4 },
  planPrice: { ...typography.display, color: colors.text, marginTop: spacing.sm },
  planBody: { ...typography.small, lineHeight: 20, color: colors.textSecondary, marginTop: spacing.sm },
  sectionTitle: { ...typography.h2, color: colors.text, marginBottom: spacing.sm },
  sectionBody: { ...typography.small, color: colors.textSecondary, marginBottom: spacing.sm },
  priceRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: spacing.sm },
  priceText: { ...typography.body, color: colors.text },
  priceEmphasis: { fontWeight: "600" },
  totalDivider: { height: 1, backgroundColor: colors.divider, marginVertical: spacing.sm },
  cardTitle: { ...typography.bodyBold, color: colors.text, marginBottom: spacing.xs },
  cardBody: { ...typography.small, color: colors.textSecondary },
});
