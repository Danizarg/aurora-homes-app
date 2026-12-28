import { useEffect, useState } from "react";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { colors, spacing, typography } from "../constants/theme";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Divider } from "../components/ui/Divider";
import { ScreenHeader } from "../components/ui/ScreenHeader";
import { useSession } from "../lib/auth/session";
import { offersFor, planInfo, type PlanInfo } from "../lib/billing/plans";
import {
  MANAGE_SUBSCRIPTIONS_URL,
  activeProducts,
  buy,
  identifyBuyer,
  loadStorePlans,
  purchasesAvailable,
  restore,
  syncPlan,
  type StorePlan,
} from "../lib/billing/purchases";
import { usePlan } from "../lib/billing/usePlan";
import { useT } from "../lib/i18n/native";
import { useFormat } from "../lib/i18n/useFormat";

/**
 * Your plan. Plans are bought here with Apple's in-app purchase and billed by Apple. A plan
 * bought some other way still counts (the database looks at both), but then there is nothing
 * to buy on this screen, so nobody pays twice.
 */
export default function PlansScreen() {
  const t = useT();
  const format = useFormat();
  const session = useSession();
  const userId = session.status === "signedIn" ? session.userId : null;
  const { plan, loading, refresh } = usePlan();
  const [store, setStore] = useState<StorePlan[]>([]);
  const [active, setActive] = useState<string[]>([]);
  const [storeProblem, setStoreProblem] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  // Bumped after a purchase or restore, to ask the store again.
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!userId || !purchasesAvailable()) return;
    let alive = true;
    (async () => {
      try {
        await identifyBuyer(userId);
        const [plans, products] = await Promise.all([loadStorePlans(), activeProducts()]);
        if (!alive) return;
        setStore(plans);
        setActive(products);
        setStoreProblem(plans.length === 0);
      } catch {
        if (alive) setStoreProblem(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [userId, reload]);

  /** "2 live homes, up to 20 photos on each." */
  const allows = (p: PlanInfo) =>
    t("plans.allows", { homes: p.listings > 1000 ? t("plans.unlimited") : format.count("count.liveHomes", p.listings), photos: format.count("count.photosEach", p.photos) });
  // The paid plans' names are brand names; only "Free" is a word.
  const nameOf = (p: PlanInfo) => (p.id === "free" ? t("plans.free") : p.name);

  async function afterChange(thanks: string) {
    const synced = await syncPlan();
    await refresh();
    setReload((n) => n + 1);
    setNote(synced ? thanks : `${thanks} ${t("plans.delay")}`);
  }

  async function subscribe(item: StorePlan) {
    setBusy(item.plan.id);
    setNote(null);
    const result = await buy(item.pkg);
    if (result === "bought") await afterChange(t("plans.bought", { plan: item.plan.name }));
    else if (result === "failed") setNote(t("plans.buyFailed"));
    setBusy(null);
  }

  async function restorePurchases() {
    setBusy("restore");
    setNote(null);
    if (await restore()) await afterChange(t("plans.restored"));
    else setNote(t("plans.restoreFailed"));
    setBusy(null);
  }

  const current: PlanInfo = planInfo(plan);
  const offers = offersFor(plan, active);
  const priceOf = (id: string) => store.find((s) => s.plan.id === id);
  const payingWithApple = active.length > 0;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader leading="back" border={false} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{t("plans.title")}</Text>

        {!userId ? (
          <>
            <Text style={styles.subtitle}>{t("plans.loggedOut")}</Text>
            <Button label={t("app.logIn")} onPress={() => router.push("/auth/login")} />
          </>
        ) : (
          <>
            <Card variant="elevated">
              <Text style={styles.eyebrow}>{t("plans.current")}</Text>
              <Text style={styles.planName}>{loading ? "…" : nameOf(current)}</Text>
              <Text style={styles.body}>{allows(current)}</Text>
            </Card>

            {note ? <Text style={styles.note}>{note}</Text> : null}

            {!purchasesAvailable() ? (
              <Text style={styles.body}>{t("plans.iphoneOnly")}</Text>
            ) : storeProblem ? (
              <Text style={styles.body}>{t("plans.storeDown")}</Text>
            ) : plan !== "free" && offers.length === 0 ? (
              <Text style={styles.body}>{t("plans.nothingToBuy")}</Text>
            ) : (
              <View style={styles.list}>
                {offers.map(({ plan: p, action }) => {
                  const listed = priceOf(p.id);
                  return (
                    <Card key={p.id}>
                      <Text style={styles.planName}>{p.name}</Text>
                      <Text style={styles.price}>{listed ? t("plans.perMonth", { price: listed.price }) : "…"}</Text>
                      <Text style={styles.body}>{allows(p)}</Text>
                      <View style={{ marginTop: spacing.md }}>
                        <Button
                          label={action === "current" ? t("plans.yours") : t(action === "switch" ? "plans.switch" : "plans.subscribe", { plan: p.name })}
                          variant={action === "current" ? "outline" : "primary"}
                          disabled={action === "current" || !listed || busy !== null}
                          loading={busy === p.id}
                          onPress={() => listed && void subscribe(listed)}
                        />
                      </View>
                    </Card>
                  );
                })}
              </View>
            )}

            {purchasesAvailable() ? (
              <View style={styles.links}>
                <Button label={t("plans.restore")} variant="link" size="sm" disabled={busy !== null} onPress={() => void restorePurchases()} />
                {payingWithApple ? (
                  <Button label={t("plans.manage")} variant="link" size="sm" onPress={() => void Linking.openURL(MANAGE_SUBSCRIPTIONS_URL)} />
                ) : null}
              </View>
            ) : null}

            <Divider />
            <Text style={styles.fine}>
              {t("plans.fine", { n: format.number(planInfo("free").photos) })}
            </Text>
            <View style={styles.links}>
              <Button label={t("legal.terms")} variant="link" size="sm" onPress={() => router.push("/legal/terms")} />
              <Button label={t("legal.privacy")} variant="link" size="sm" onPress={() => router.push("/legal/privacy")} />
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  title: { ...typography.display, color: colors.text },
  subtitle: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.sm },
  eyebrow: { ...typography.smallBold, color: colors.textSecondary, textTransform: "uppercase", letterSpacing: 0.4 },
  planName: { ...typography.h2, color: colors.text, marginTop: spacing.xs },
  price: { ...typography.bodyBold, color: colors.text, marginTop: spacing.xs },
  body: { ...typography.small, lineHeight: 20, color: colors.textSecondary, marginTop: spacing.xs },
  note: { ...typography.small, color: colors.text },
  list: { gap: spacing.md },
  links: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg, alignItems: "center" },
  fine: { ...typography.small, lineHeight: 18, color: colors.textSecondary },
});
