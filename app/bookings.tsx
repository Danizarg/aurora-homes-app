import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { colors, motion, radius, spacing, typography } from "../constants/theme";
import { ScreenHeader } from "../components/ui/ScreenHeader";
import { Badge } from "../components/ui/Badge";
import { EmptyState } from "../components/ui/EmptyState";
import { PressableScale } from "../components/ui/PressableScale";
import { Reveal } from "../components/ui/Reveal";
import { findListings } from "../lib/listings/lookup";
import { useSession } from "../lib/auth/session";
import { fetchConversations, fetchRequests, setRequestStatus } from "../lib/supabase/social";
import { Button } from "../components/ui/Button";
import { describeBooking } from "../lib/booking/dates";
import { listingName } from "../lib/social/names";
import { useT } from "../lib/i18n/native";
import { useFormat } from "../lib/i18n/useFormat";
import type { BookingRequest, Conversation, Listing } from "../types";

const statusTone = { pending: "muted", confirmed: "success", declined: "outline", cancelled: "outline" } as const;

/** Airbnb's "Trips": every stay, move-in or viewing the user has requested. */
export default function BookingsScreen() {
  const t = useT();
  const format = useFormat();
  const [bookings, setBookings] = useState<BookingRequest[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [homes, setHomes] = useState<Listing[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const session = useSession();
  const me = session.status === "signedIn" ? session.userId : null;
  // Nothing is drawn under the heading until the first read is back, so
  // "No trips booked" never flashes up ahead of the requests themselves.
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(() => {
    if (session.status === "loading") return;
    if (!me) {
      setBookings([]);
      setLoaded(true);
      return;
    }
    Promise.all([fetchRequests(me), fetchConversations(me)])
      .then(async ([{ made }, threads]) => {
        setBookings(made);
        setConversations(threads);
        setError(null);
        setFailed(false);
        setHomes(await findListings(made.map((b) => b.listing_id)));
      })
      .catch(() => setFailed(true))
      .finally(() => setLoaded(true));
  }, [me, session.status]);

  useFocusEffect(load);

  const over = (b: BookingRequest) => b.status === "declined" || b.status === "cancelled";
  const upcoming = bookings.filter((b) => !over(b));
  const past = bookings.filter(over);

  async function cancel(id: string) {
    const result = await setRequestStatus(id, "cancelled");
    if (!result.ok) return setError(result.message);
    load();
  }

  function listingFor(b: BookingRequest) {
    return homes.find((l) => l.id === b.listing_id);
  }

  // A plain function rather than a component declared in here: a component
  // made anew on every render would remount each row, and its photo, each time.
  function renderRow(b: BookingRequest) {
    const listing = listingFor(b);
    const conversation = conversations.find((c) => c.listing_id === b.listing_id);
    return (
      <PressableScale
        key={b.id}
        pressedScale={0.98}
        accessibilityRole="button"
        style={styles.row}
        onPress={() => (conversation ? router.push(`/messages/${conversation.id}`) : router.push(`/listing/${b.listing_id}`))}
      >
        <Image source={{ uri: listing?.images[0]?.uri }} style={styles.thumb} contentFit="cover" transition={motion.image} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>{listingName(t, b.listing_title)}</Text>
          <Text style={styles.meta}>{describeBooking(b, t, format)}{b.guests ? ` · ${format.count("count.guests", b.guests)}` : ""}</Text>
          <Badge label={t(`bookings.${b.status}`)} tone={statusTone[b.status]} style={{ marginTop: spacing.sm }} />
          {!over(b) ? <Button label={t("bookings.cancel")} variant="link" size="sm" onPress={() => void cancel(b.id)} style={{ marginTop: spacing.sm, alignSelf: "flex-start" }} /> : null}
        </View>
      </PressableScale>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader leading="back" border={false} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.heading}>{t("bookings.title")}</Text>
        {error || failed ? <Text style={styles.meta} accessibilityRole="alert">{error ?? t("bookings.failed")}</Text> : null}
        {!loaded ? null : (
          <Reveal variant="fade">
            {bookings.length === 0 ? (
              <EmptyState
                title={t(me ? "bookings.none" : "bookings.loggedOut")}
                subtitle={t("bookings.none.body")}
                actionLabel={t(me ? "app.exploring" : "app.logIn")}
                onAction={() => router.push(me ? "/(tabs)" : "/auth/login")}
              />
            ) : (
              <>
                {upcoming.map(renderRow)}
                {past.length > 0 ? (
                  <>
                    <Text style={styles.section}>{t("bookings.over")}</Text>
                    {past.map(renderRow)}
                  </>
                ) : null}
              </>
            )}
          </Reveal>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  heading: { ...typography.display, color: colors.text, marginBottom: spacing.lg },
  section: { ...typography.h3, color: colors.text, marginTop: spacing.lg, marginBottom: spacing.sm },
  row: { flexDirection: "row", gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  thumb: { width: 88, height: 88, borderRadius: radius.md, backgroundColor: colors.bgSecondary },
  title: { ...typography.bodyBold, color: colors.text },
  meta: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
});
