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

const homes = (n: number) => (n === 1 ? "1 live home" : `${n} live homes`);

/**
 * Your plan. Plans are bought here with Apple's in-app purchase and billed by Apple. A plan
 * bought some other way still counts (the database looks at both), but then there is nothing
 * to buy on this screen, so nobody pays twice.
 */
export default function PlansScreen() {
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

  async function afterChange(thanks: string) {
    const synced = await syncPlan();
    await refresh();
    setReload((n) => n + 1);
    setNote(synced ? thanks : `${thanks} It can take a minute to show here.`);
  }

  async function subscribe(item: StorePlan) {
    setBusy(item.plan.id);
    setNote(null);
    const result = await buy(item.pkg);
    if (result === "bought") await afterChange(`Thank you. Your ${item.plan.name} plan is on.`);
    else if (result === "failed") setNote("The purchase didn't go through. If you were charged, your plan shows up shortly, or tap Restore purchases.");
    setBusy(null);
  }

  async function restorePurchases() {
    setBusy("restore");
    setNote(null);
    if (await restore()) await afterChange("Your purchases are restored.");
    else setNote("We couldn't reach the App Store. Try again in a moment.");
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
        <Text style={styles.title}>Your plan</Text>

        {!userId ? (
          <>
            <Text style={styles.subtitle}>Log in to see your plan or choose a bigger one.</Text>
            <Button label="Log in" onPress={() => router.push("/auth/login")} />
          </>
        ) : (
          <>
            <Card variant="elevated">
              <Text style={styles.eyebrow}>Current plan</Text>
              <Text style={styles.planName}>{loading ? "…" : current.name}</Text>
              <Text style={styles.body}>
                {current.listings > 1000 ? "As many live homes as you need" : homes(current.listings)}, up to {current.photos} photos on each.
              </Text>
            </Card>

            {note ? <Text style={styles.note}>{note}</Text> : null}

            {!purchasesAvailable() ? (
              <Text style={styles.body}>Plans can be changed in the iPhone app.</Text>
            ) : storeProblem ? (
              <Text style={styles.body}>The App Store isn&rsquo;t answering right now, so plans can&rsquo;t be shown. Please try again later.</Text>
            ) : plan !== "free" && offers.length === 0 ? (
              <Text style={styles.body}>You already have a plan, so there is nothing to buy here.</Text>
            ) : (
              <View style={styles.list}>
                {offers.map(({ plan: p, action }) => {
                  const listed = priceOf(p.id);
                  return (
                    <Card key={p.id}>
                      <Text style={styles.planName}>{p.name}</Text>
                      <Text style={styles.price}>{listed ? `${listed.price} / month` : "…"}</Text>
                      <Text style={styles.body}>
                        {homes(p.listings)}, up to {p.photos} photos on each.
                      </Text>
                      <View style={{ marginTop: spacing.md }}>
                        <Button
                          label={action === "current" ? "Your plan" : action === "switch" ? `Switch to ${p.name}` : `Subscribe to ${p.name}`}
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
                <Button label="Restore purchases" variant="link" size="sm" disabled={busy !== null} onPress={() => void restorePurchases()} />
                {payingWithApple ? (
                  <Button label="Manage or cancel subscription" variant="link" size="sm" onPress={() => void Linking.openURL(MANAGE_SUBSCRIPTIONS_URL)} />
                ) : null}
              </View>
            ) : null}

            <Divider />
            <Text style={styles.fine}>
              Plans are monthly subscriptions. Payment is charged to your Apple Account when you confirm the purchase. A plan renews every month at the price shown unless you cancel at least 24 hours before the end of the current month. You can manage or cancel it any time in Settings › your name › Subscriptions on your iPhone. Free is free for as long as you like: one live home with up to 15 photos.
            </Text>
            <View style={styles.links}>
              <Button label="Terms of service" variant="link" size="sm" onPress={() => router.push("/legal/terms")} />
              <Button label="Privacy policy" variant="link" size="sm" onPress={() => router.push("/legal/privacy")} />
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
