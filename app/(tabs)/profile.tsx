import { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, layout, radius, shadow, spacing, typography } from "../../constants/theme";
import { Avatar } from "../../components/ui/Avatar";
import { Divider } from "../../components/ui/Divider";
import { PressableScale } from "../../components/ui/PressableScale";
import { Button } from "../../components/ui/Button";
import { useDiscovery } from "../../lib/store/discovery";
import { haptic } from "../../lib/ui/haptics";
import { getSavedListingIds } from "../../lib/storage/saved";
import { fetchMyListings } from "../../lib/supabase/listings";
import { fetchBlocked, fetchRequests, unblockUser } from "../../lib/supabase/social";
import { invalidateRemoteListings } from "../../lib/search/service";
import { useSession } from "../../lib/auth/session";
import { deleteAccount, signOut } from "../../lib/auth/service";
import { hasAiConsent, setAiConsent } from "../../lib/ai/consent";
import { activeProducts } from "../../lib/billing/purchases";

type MenuItem = { icon: keyof typeof Ionicons.glyphMap; label: string; route: string };

const settings: MenuItem[] = [
  { icon: "business-outline", label: "Owner dashboard", route: "/owner-dashboard" },
  { icon: "shield-checkmark-outline", label: "Trust & verification", route: "/trust" },
  { icon: "ribbon-outline", label: "Your plan", route: "/plans" },
  { icon: "pricetag-outline", label: "Pricing & fees", route: "/pricing" },
];

const support: MenuItem[] = [
  { icon: "help-circle-outline", label: "Contact Zouza", route: "/contact" },
  { icon: "document-text-outline", label: "Terms of service", route: "/legal/terms" },
  { icon: "lock-closed-outline", label: "Privacy policy", route: "/legal/privacy" },
  { icon: "information-circle-outline", label: "Disclaimer", route: "/legal/disclaimer" },
];

/** Airbnb Profile: large title, elevated identity card, two stat tiles, "host" promo card, settings lists with hairlines. */
export default function ProfileScreen() {
  const [savedCount, setSavedCount] = useState(0);
  const [myListingsCount, setMyListingsCount] = useState(0);
  const [bookingsCount, setBookingsCount] = useState(0);
  const voice = useDiscovery((s) => s.voice);
  const setVoice = useDiscovery((s) => s.setVoice);
  const setOnboardingDone = useDiscovery((s) => s.setOnboardingDone);
  const resetAll = useDiscovery((s) => s.resetAll);
  const [confirmReset, setConfirmReset] = useState(false);
  const [aiAllowed, setAiAllowed] = useState(false);
  const [blocked, setBlocked] = useState<{ id: string; name: string }[]>([]);
  const [deleteStep, setDeleteStep] = useState<"idle" | "confirm" | "deleting" | "failed">("idle");
  const session = useSession();
  const userId = session.status === "signedIn" ? session.userId : null;
  // Apple bills a plan bought in the app, and deleting the account does not stop that.
  const [paysApple, setPaysApple] = useState(false);
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    void activeProducts().then((products) => {
      if (alive) setPaysApple(products.length > 0);
    });
    return () => {
      alive = false;
    };
  }, [userId]);
  const displayName = session.status === "signedIn" ? session.fullName || session.email.split("@")[0] : "";

  // Two taps within a few seconds, so a stray touch can't wipe the device state.
  function startFresh() {
    haptic.select();
    if (!confirmReset) {
      setConfirmReset(true);
      setTimeout(() => setConfirmReset(false), 8000);
      return;
    }
    setConfirmReset(false);
    void resetAll().then(() => router.replace("/intro"));
  }

  async function unblock(id: string) {
    if (!userId) return;
    const result = await unblockUser(userId, id);
    if (!result.ok) return;
    invalidateRemoteListings();
    setBlocked((all) => all.filter((b) => b.id !== id));
  }

  // Permanent, so it takes a second, deliberate tap on a button that says what goes.
  async function removeAccount() {
    haptic.select();
    setDeleteStep("deleting");
    const { ok } = await deleteAccount();
    if (!ok) return setDeleteStep("failed");
    await resetAll();
    setDeleteStep("idle");
    router.replace("/intro");
  }

  useFocusEffect(
    useCallback(() => {
      getSavedListingIds().then((ids) => setSavedCount(ids.length));
      Promise.resolve(userId ? fetchMyListings(userId) : []).then((mine) => setMyListingsCount(mine.length));
      void hasAiConsent().then(setAiAllowed);
      if (!userId) {
        setBlocked([]);
        return setBookingsCount(0);
      }
      fetchBlocked(userId).then(setBlocked).catch(() => {});
      fetchRequests(userId)
        .then(({ made }) => setBookingsCount(made.filter((x) => x.status === "pending" || x.status === "confirmed").length))
        .catch(() => {});
    }, [userId])
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>Profile</Text>
        </View>

        <View style={styles.identityCard}>
          {session.status === "signedIn" ? (
            <>
              <Avatar name={displayName} size={88} />
              <Text style={styles.name}>{displayName}</Text>
              <Text style={styles.role}>{session.email}</Text>
            </>
          ) : session.status === "signedOut" ? (
            <>
              <Avatar name="Zouza" size={88} />
              <Text style={styles.name}>Not logged in</Text>
              <Button label="Log in or sign up" variant="dark" size="sm" onPress={() => router.push("/auth/login")} style={{ marginTop: spacing.md }} />
            </>
          ) : (
            <Avatar name="Zouza" size={88} />
          )}
        </View>

        <View style={styles.tiles}>
          <StatTile icon="albums-outline" label="My listings" value={myListingsCount} onPress={() => router.push("/owner-dashboard")} />
          <StatTile icon="heart-outline" label="Saved homes" value={savedCount} onPress={() => router.push("/(tabs)/wishlists")} />
          <StatTile icon="calendar-outline" label="Trips & viewings" value={bookingsCount} onPress={() => router.push("/bookings")} />
        </View>

        <PressableScale pressedScale={0.98} accessibilityRole="button" style={styles.hostCard} onPress={() => router.push("/(tabs)/ai")}>
          <View style={{ flex: 1 }}>
            <Text style={styles.hostTitle}>List your home with Suzi</Text>
            <Text style={styles.hostBody}>Upload photos and answer a few questions. Suzi writes the listing. Free to list, no commission.</Text>
          </View>
          <Ionicons name="camera-outline" size={32} color={colors.text} />
        </PressableScale>

        <Text style={styles.sectionTitle}>Settings</Text>
        {settings.map((item, i) => (
          <MenuRow key={item.label} item={item} last={i === settings.length - 1} />
        ))}

        <Divider gap={spacing.md} />

        <Text style={styles.sectionTitle}>Suza</Text>
        <View style={styles.menuRow}>
          <Ionicons name="volume-high-outline" size={24} color={colors.text} />
          <Text style={styles.menuLabel}>Suza speaks her replies</Text>
          <Switch value={voice.speak} onValueChange={(v) => setVoice({ speak: v })} trackColor={{ true: colors.text, false: colors.border }} thumbColor={colors.white} />
        </View>
        <View style={styles.menuRow}>
          <Ionicons name="sparkles-outline" size={24} color={colors.text} />
          <View style={{ flex: 1 }}>
            <Text style={styles.menuLabel}>Allow AI services</Text>
            <Text style={styles.menuSub}>Sends what you tell Suza and your listing details to OpenAI.</Text>
          </View>
          <Switch value={aiAllowed} onValueChange={(v) => { setAiAllowed(v); void setAiConsent(v); }} trackColor={{ true: colors.text, false: colors.border }} thumbColor={colors.white} />
        </View>
        <PressableScale pressedScale={0.98} accessibilityRole="button" style={styles.menuRow} onPress={() => { setVoice({ replayIntro: true }); setOnboardingDone(false); router.replace("/intro"); }}>
          <Ionicons name="earth-outline" size={24} color={colors.text} />
          <Text style={styles.menuLabel}>Replay the Earth intro</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.text} />
        </PressableScale>
        <PressableScale pressedScale={0.98} accessibilityRole="button" style={[styles.menuRow, { borderBottomWidth: 0 }]} onPress={startFresh}>
          <Ionicons name="refresh-outline" size={24} color={confirmReset ? colors.error : colors.text} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.menuLabel, confirmReset && { color: colors.error }]}>{confirmReset ? "Tap again to start fresh" : "Start fresh"}</Text>
            <Text style={styles.menuSub}>{confirmReset ? "Clears saved homes, your listings, bookings, chats and preferences on this device." : "Reset the app as if newly installed, intro included."}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.text} />
        </PressableScale>

        <Divider gap={spacing.md} />

        {blocked.length > 0 ? (
          <>
            <Text style={styles.sectionTitle}>Blocked people</Text>
            {blocked.map((person) => (
              <View key={person.id} style={styles.menuRow}>
                <Text style={styles.menuLabel}>{person.name}</Text>
                <Button label="Unblock" variant="link" size="sm" onPress={() => void unblock(person.id)} />
              </View>
            ))}
            <Divider gap={spacing.md} />
          </>
        ) : null}

        <Text style={styles.sectionTitle}>Support & legal</Text>
        {support.map((item, i) => (
          <MenuRow key={item.label} item={item} last={i === support.length - 1} />
        ))}

        <Divider gap={spacing.md} />

        {session.status === "signedIn" ? (
          <PressableScale
            pressedScale={0.96}
            accessibilityRole="button"
            hitSlop={8}
            // The card above switches to "Not logged in" in place; nothing to navigate to.
            onPress={() => void signOut()}
            style={{ paddingVertical: spacing.sm, alignSelf: "flex-start" }}
          >
            <Text style={styles.logout}>Log out</Text>
          </PressableScale>
        ) : null}
        {session.status === "signedIn" ? (
          <View style={styles.danger}>
            {deleteStep === "idle" ? (
              <PressableScale pressedScale={0.96} accessibilityRole="button" hitSlop={8} onPress={() => setDeleteStep("confirm")} style={{ alignSelf: "flex-start" }}>
                <Text style={styles.deleteLink}>Delete account</Text>
              </PressableScale>
            ) : (
              <>
                <Text style={styles.menuSub}>
                  {deleteStep === "failed"
                    ? "We couldn't delete your account. Check your connection and try again, or write to info@zouza.ai."
                    : `This permanently removes your account, your listings and their photos, and your messages. It cannot be undone.${userId && paysApple ? " Your plan is billed by Apple and deleting your account does not cancel it: cancel it first in Settings › your name › Subscriptions." : ""}`}
                </Text>
                <Button
                  label={deleteStep === "deleting" ? "Deleting…" : "Delete my account for good"}
                  variant="dark"
                  size="sm"
                  disabled={deleteStep === "deleting"}
                  onPress={() => void removeAccount()}
                />
                {deleteStep !== "deleting" ? (
                  <PressableScale pressedScale={0.96} accessibilityRole="button" hitSlop={8} onPress={() => setDeleteStep("idle")} style={{ alignSelf: "flex-start" }}>
                    <Text style={styles.logout}>Keep my account</Text>
                  </PressableScale>
                ) : null}
              </>
            )}
          </View>
        ) : null}
        <Text style={styles.version}>Version 1.0.0</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function StatTile({ icon, label, value, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: number; onPress: () => void }) {
  return (
    <PressableScale pressedScale={0.96} accessibilityRole="button" style={styles.tile} onPress={onPress}>
      <Ionicons name={icon} size={24} color={colors.text} />
      <Text style={styles.tileValue}>{value}</Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </PressableScale>
  );
}

function MenuRow({ item, last }: { item: MenuItem; last?: boolean }) {
  return (
    <PressableScale pressedScale={0.98} accessibilityRole="button" style={[styles.menuRow, last && { borderBottomWidth: 0 }]} onPress={() => router.push(item.route as never)}>
      <Ionicons name={item.icon} size={24} color={colors.text} />
      <Text style={styles.menuLabel}>{item.label}</Text>
      <Ionicons name="chevron-forward" size={18} color={colors.text} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.xxl + layout.tabBarHeight },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.lg },
  title: { ...typography.display, color: colors.text },
  identityCard: {
    alignItems: "center", backgroundColor: colors.white, borderRadius: radius.xl, paddingVertical: spacing.lg + spacing.sm,
    ...shadow.card, marginBottom: spacing.lg,
  },
  name: { ...typography.h2, color: colors.text, marginTop: spacing.md },
  role: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  tiles: { flexDirection: "row", gap: spacing.sm + 2, marginBottom: spacing.lg },
  tile: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, backgroundColor: colors.white },
  tileValue: { ...typography.h3, color: colors.text, marginTop: spacing.sm + 4 },
  tileLabel: { ...typography.micro, color: colors.textSecondary, marginTop: 2 },
  hostCard: {
    flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.white, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border, padding: spacing.md, marginBottom: spacing.xl,
  },
  hostTitle: { ...typography.bodyBold, color: colors.text },
  hostBody: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  sectionTitle: { ...typography.h2, color: colors.text, marginBottom: spacing.sm },
  menuRow: { flexDirection: "row", alignItems: "center", paddingVertical: spacing.md, gap: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  menuLabel: { ...typography.body, color: colors.text, flex: 1 },
  menuSub: { ...typography.micro, color: colors.textSecondary, marginTop: 2 },
  logout: { ...typography.body, color: colors.text, textDecorationLine: "underline" },
  danger: { marginTop: spacing.md, gap: spacing.sm, alignItems: "flex-start" },
  deleteLink: { ...typography.small, color: colors.error, textDecorationLine: "underline" },
  version: { ...typography.micro, color: colors.textSecondary, marginTop: spacing.lg },
});
