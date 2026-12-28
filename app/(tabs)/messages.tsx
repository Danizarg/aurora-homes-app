import { useCallback, useMemo, useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { colors, layout, motion, radius, spacing, typography } from "../../constants/theme";
import { Avatar } from "../../components/ui/Avatar";
import { Chip } from "../../components/ui/Chip";
import { IconButton } from "../../components/ui/IconButton";
import { EmptyState } from "../../components/ui/EmptyState";
import { PressableScale } from "../../components/ui/PressableScale";
import { Reveal } from "../../components/ui/Reveal";
import { findListings } from "../../lib/listings/lookup";
import { useSession } from "../../lib/auth/session";
import { fetchConversations } from "../../lib/supabase/social";
import { listingName, personName } from "../../lib/social/names";
import { useT } from "../../lib/i18n/native";
import { useFormat, type Format } from "../../lib/i18n/useFormat";
import type { Conversation, Listing } from "../../types";

type Filter = "all" | "unread" | "bookings";

function relativeTime(iso: string, format: Format) {
  const date = new Date(iso);
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  if (days <= 0) return format.date(date, { hour: "2-digit", minute: "2-digit" });
  if (days < 7) return format.date(date, { weekday: "short" });
  return format.date(date, { day: "numeric", month: "short" });
}

/** Airbnb Inbox: only real threads (started from a booking request or "Message owner"); nothing is seeded. */
export default function MessagesScreen() {
  const t = useT();
  const format = useFormat();
  const [filter, setFilter] = useState<Filter>("all");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [homes, setHomes] = useState<Listing[]>([]);
  const [failed, setFailed] = useState(false);
  const session = useSession();
  const me = session.status === "signedIn" ? session.userId : null;
  // The empty state waits for the first read, so "You don't have any
  // messages" never flashes up ahead of the conversations themselves.
  const [loaded, setLoaded] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (session.status === "loading") return;
      if (!me) {
        setConversations([]);
        setLoaded(true);
        return;
      }
      fetchConversations(me)
        .then(async (found) => {
          setConversations(found);
          setFailed(false);
          setHomes(await findListings(found.map((c) => c.listing_id)));
        })
        .catch(() => setFailed(true))
        .finally(() => setLoaded(true));
    }, [me, session.status])
  );

  const visible = useMemo(() => {
    if (filter === "unread") return conversations.filter((c) => c.unread);
    if (filter === "bookings") return conversations.filter((c) => !!c.booking_id);
    return conversations;
  }, [filter, conversations]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.title}>{t("tab.messages")}</Text>
        <View style={styles.headerActions}>
          <IconButton icon="calendar-outline" accessibilityLabel={t("messages.toBookings")} size={40} variant="outline" onPress={() => router.push("/bookings")} />
        </View>
      </View>

      <View style={styles.chips}>
        <Chip label={t("messages.all")} active={filter === "all"} onPress={() => setFilter("all")} />
        <Chip label={t("messages.unread")} active={filter === "unread"} onPress={() => setFilter("unread")} />
        <Chip label={t("messages.bookings")} active={filter === "bookings"} onPress={() => setFilter("bookings")} />
      </View>

      <FlatList
        data={visible}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          !loaded ? undefined : <EmptyState
            title={t(!me ? "messages.loggedOut" : failed ? "messages.failed" : "messages.none")}
            subtitle={t(!me ? "messages.loggedOut.body" : failed ? "messages.failed.body" : "messages.none.body")}
            actionLabel={t(!me ? "app.logIn" : "app.exploring")}
            onAction={() => router.push(!me ? "/auth/login" : "/(tabs)")}
          />
        }
        renderItem={({ item, index }) => {
          const listing = homes.find((l) => l.id === item.listing_id);
          const thumb = listing?.images[0]?.uri;
          return (
            <Reveal index={index}>
            <PressableScale pressedScale={0.98} accessibilityRole="button" style={styles.row} onPress={() => router.push(`/messages/${item.id}`)}>
              <View style={styles.avatarWrap}>
                <Avatar name={personName(t, item.participant_name)} size={56} />
                {thumb ? <Image source={{ uri: thumb }} style={styles.thumb} contentFit="cover" transition={motion.image} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.rowTop}>
                  <Text style={styles.name} numberOfLines={1}>{personName(t, item.participant_name)}</Text>
                  <Text style={styles.time}>{relativeTime(item.last_message_at, format)}</Text>
                </View>
                <Text style={[styles.preview, item.unread && styles.previewUnread]} numberOfLines={1}>{item.last_message}</Text>
                <Text style={styles.listing} numberOfLines={1}>
                  {listingName(t, item.listing_title)}{item.booking_id ? ` · ${t("messages.bookingRequest")}` : ""}
                </Text>
              </View>
              {item.unread ? <View style={styles.unreadDot} /> : null}
            </PressableScale>
            </Reveal>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.md },
  title: { ...typography.display, color: colors.text },
  headerActions: { flexDirection: "row", gap: spacing.sm },
  chips: { flexDirection: "row", paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  listContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl + layout.tabBarHeight },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: spacing.md, gap: spacing.md },
  avatarWrap: { width: 60, height: 60 },
  thumb: { position: "absolute", end: -4, bottom: -2, width: 28, height: 28, borderRadius: radius.sm, borderWidth: 2, borderColor: colors.white, backgroundColor: colors.bgSecondary },
  rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  name: { ...typography.bodyMedium, color: colors.text, flex: 1 },
  time: { ...typography.micro, color: colors.textSecondary },
  preview: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  previewUnread: { color: colors.text, fontWeight: "600" },
  listing: { ...typography.micro, color: colors.textSecondary, marginTop: 2 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
});
