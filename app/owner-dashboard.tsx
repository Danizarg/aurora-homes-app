import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, motion, radius, spacing, typography } from "../constants/theme";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Divider } from "../components/ui/Divider";
import { PressableScale } from "../components/ui/PressableScale";
import { Reveal } from "../components/ui/Reveal";
import { ScreenHeader } from "../components/ui/ScreenHeader";
import { SkeletonRow } from "../components/ui/Skeleton";
import { Avatar } from "../components/ui/Avatar";
import { VerificationRow } from "../components/listings/VerificationRow";
import { ManageSheet } from "../components/listings/ManageSheet";
import { fetchRequests, setRequestStatus } from "../lib/supabase/social";
import { describeBooking } from "../lib/booking/dates";
import { useSession } from "../lib/auth/session";
import { isSupabaseConfigured } from "../lib/supabase/client";
import { fetchMyListings, fetchVerification, type VerificationStates } from "../lib/supabase/listings";
import { FORWARD_ICON } from "../lib/i18n/direction";
import { useT } from "../lib/i18n/native";
import { bedroomsText, priceLine } from "../lib/listings/presentation";
import type { BookingRequest, Listing } from "../types";

/** Airbnb Host "Listings" page: large title, dark "Add listing" button, thumbnail rows, hairline sections. */
export default function OwnerDashboardScreen() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [verification, setVerification] = useState<VerificationStates | null>();
  const [requests, setRequests] = useState<BookingRequest[]>([]);
  // Until the first read comes back there is nothing true to say, so the page
  // holds placeholder rows instead of flashing "No published listings yet".
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = useT();
  const session = useSession();
  const signedOut = isSupabaseConfigured && session.status === "signedOut";
  const userId = session.status === "signedIn" ? session.userId : null;
  const [managing, setManaging] = useState<Listing | null>(null);
  const [version, setVersion] = useState(0);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        try {
          const homes = userId ? await fetchMyListings(userId) : [];
          setListings(homes);
          // On its own: a home's checks failing to load says nothing about the rest of the page.
          fetchVerification(homes.map((l) => l.id)).then(setVerification, () => setVerification(undefined));
          setRequests(userId ? (await fetchRequests(userId)).received : []);
          setError(null);
        } catch {
          setError(t("dash.requests.failed"));
        } finally {
          setLoaded(true);
        }
      })();
      // `version` moves when a listing is edited, so the list is read again.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userId, version])
  );

  async function answer(id: string, status: "confirmed" | "declined") {
    const result = await setRequestStatus(id, status);
    if (!result.ok) return setError(result.message);
    setError(null);
    setRequests((all) => all.map((r) => (r.id === id ? { ...r, status } : r)));
  }

  const published = listings.filter((l) => l.status === "published");
  const drafts = listings.filter((l) => l.status === "draft");
  const offline = listings.filter((l) => l.status !== "published" && l.status !== "draft");

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader leading="back" border={false} right={<Button label={t("dash.add")} variant="dark" size="sm" onPress={() => router.push("/create-listing")} />} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{t("dash.title")}</Text>

        {signedOut ? (
          <Reveal variant="fade">
            <Text style={styles.muted}>{t("dash.logIn")}</Text>
            <Button label={t("common.logIn")} variant="dark" onPress={() => router.push("/auth/login")} style={{ marginTop: spacing.md, alignSelf: "flex-start" }} />
          </Reveal>
        ) : !loaded || session.status === "loading" ? (
          <View>
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
          </View>
        ) : (
          <Reveal variant="fade">
            {drafts.length > 0 ? (
              <>
                <Text style={styles.sectionTitle}>{t("draft.sectionTitle")} ({drafts.length})</Text>
                {drafts.map((l) => <ListingRow key={l.id} listing={l} verification={verification} onPress={() => setManaging(l)} />)}
                <Divider />
              </>
            ) : null}

            <Text style={styles.sectionTitle}>{t("dash.published", { n: published.length })}</Text>
            {published.length === 0 ? (
              <Text style={styles.muted}>{t("dash.published.none")}</Text>
            ) : (
              published.map((l) => <ListingRow key={l.id} listing={l} verification={verification} onPress={() => setManaging(l)} />)
            )}

            <Divider />

            {offline.length > 0 ? (
              <>
                <Text style={styles.sectionTitle}>{t("dash.offline", { n: offline.length })}</Text>
                {offline.map((l) => <ListingRow key={l.id} listing={l} verification={verification} onPress={() => setManaging(l)} />)}
                <Divider />
              </>
            ) : null}

            <Text style={styles.sectionTitle}>{t("dash.requests")}</Text>
            {error ? <Text style={styles.muted}>{error}</Text> : null}
            {requests.length === 0 ? <Text style={styles.muted}>{t("dash.requests.none")}</Text> : null}
            {requests.map((r, i) => (
              <View key={r.id} style={[styles.requestRow, i === requests.length - 1 && { borderBottomWidth: 0 }]}>
                <Avatar name={r.requester_name || t("dash.guest")} size={44} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.requestName} numberOfLines={1}>{r.listing_title}</Text>
                  <Text style={styles.requestMeta}>{r.requester_name ? `${r.requester_name} · ` : ""}{describeBooking(r)}{r.guests ? ` · ${t("dash.guests", { n: r.guests })}` : ""}</Text>
                  {r.status === "pending" ? (
                    <View style={styles.requestActions}>
                      <Button label={t("dash.confirm")} variant="dark" size="sm" onPress={() => void answer(r.id, "confirmed")} />
                      <Button label={t("dash.decline")} variant="outline" size="sm" onPress={() => void answer(r.id, "declined")} />
                    </View>
                  ) : null}
                </View>
                <Badge label={t(`dash.status.${r.status}`)} tone={r.status === "confirmed" ? "success" : "muted"} />
              </View>
            ))}
          </Reveal>
        )}
      </ScrollView>
      <ManageSheet listing={managing} onClose={() => setManaging(null)} onChanged={() => setVersion((v) => v + 1)} />
    </SafeAreaView>
  );
}

function ListingRow({ listing, verification, onPress }: { listing: Listing; verification: VerificationStates | null | undefined; onPress: () => void }) {
  const t = useT();
  return (
    <View>
      <PressableScale pressedScale={0.98} accessibilityRole="button" style={styles.listingRow} onPress={onPress}>
        <Image source={{ uri: listing.images[0]?.uri }} style={styles.thumb} contentFit="cover" transition={motion.image} />
        <View style={{ flex: 1 }}>
          <Text style={styles.listingTitle} numberOfLines={1}>{listing.title}</Text>
          <Text style={styles.listingMeta}>{listing.city} · {bedroomsText(listing.bedrooms)} · {priceLine(listing)}</Text>
        </View>
        {listing.status === "draft" ? <Badge label={t("draft.badge")} tone="muted" /> : null}
        <Ionicons name={FORWARD_ICON} size={18} color={colors.text} />
      </PressableScale>
      <VerificationRow listing={listing} states={verification} />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  title: { ...typography.display, color: colors.text, marginBottom: spacing.xl },
  sectionTitle: { ...typography.h2, color: colors.text, marginBottom: spacing.md },
  muted: { ...typography.small, color: colors.textSecondary },
  listingRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm + 2 },
  thumb: { width: 64, height: 64, borderRadius: radius.sm, backgroundColor: colors.bgSecondary },
  listingTitle: { ...typography.bodyMedium, color: colors.text },
  listingMeta: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  requestRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  requestName: { ...typography.bodyMedium, color: colors.text },
  requestMeta: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  requestActions: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
});
