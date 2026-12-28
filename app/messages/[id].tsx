import { useCallback, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "../../constants/theme";
import { IconButton } from "../../components/ui/IconButton";
import { Avatar } from "../../components/ui/Avatar";
import { ZMark } from "../../components/brand/ZMark";
import { ReportSheet } from "../../components/safety/ReportSheet";
import { useSession } from "../../lib/auth/session";
import { fetchRequests, fetchThread, markRead, sendMessage, watchMessages } from "../../lib/supabase/social";
import { describeBooking } from "../../lib/booking/dates";
import { listingName, personName } from "../../lib/social/names";
import { arrowIcon } from "../../components/ui/Arrow";
import { useT } from "../../lib/i18n/native";
import { useFormat } from "../../lib/i18n/useFormat";
import type { BookingRequest, Conversation, Message } from "../../types";

export default function ConversationScreen() {
  const t = useT();
  const format = useFormat();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [conversation, setConversation] = useState<Conversation | undefined>();
  const [booking, setBooking] = useState<BookingRequest | undefined>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  /** A message key, unlike `error`, so the effect that sets it doesn't depend on the language. */
  const [problem, setProblem] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const session = useSession();
  const me = session.status === "signedIn" ? session.userId : null;

  const add = useCallback((message: Message) => setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message])), []);

  useFocusEffect(
    useCallback(() => {
      if (!id || !me) return;
      let alive = true;
      fetchThread(me, id)
        .then(async (thread) => {
          if (!alive) return;
          if (!thread) return setProblem("messages.gone");
          setConversation(thread.conversation);
          setMessages(thread.messages);
          setProblem(null);
          void markRead(id);
          if (thread.conversation.booking_id) {
            const { made, received } = await fetchRequests(me);
            if (alive) setBooking([...made, ...received].find((b) => b.id === thread.conversation.booking_id));
          }
        })
        .catch(() => alive && setProblem("messages.threadFailed"));
      const stop = watchMessages(me, id, (message) => {
        add(message);
        void markRead(id);
      });
      return () => {
        alive = false;
        stop();
      };
    }, [id, me, add])
  );

  async function send() {
    const text = input.trim();
    if (!text || !id || !me) return;
    setInput("");
    setError(null);
    const result = await sendMessage(me, id, text);
    if (result.ok) return add(result.data);
    setInput(text);
    setError(result.message);
  }

  const name = personName(t, conversation?.participant_name);

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <IconButton icon={arrowIcon("back")} accessibilityLabel={t("common.back")} variant="plain" size={40} onPress={() => router.back()} />
        <Pressable style={styles.headerCenter} onPress={() => conversation && router.push(`/listing/${conversation.listing_id}`)}>
          <Avatar name={name} size={32} />
          <View style={{ marginStart: spacing.sm }}>
            <Text style={styles.headerTitle}>{name}</Text>
            <Text style={styles.headerSubtitle} numberOfLines={1}>{conversation ? listingName(t, conversation.listing_title) : ""}</Text>
          </View>
        </Pressable>
        <IconButton icon="ellipsis-horizontal" accessibilityLabel={t("messages.reportOrBlock")} variant="plain" size={40} onPress={() => conversation && setReportOpen(true)} />
      </View>

      {booking ? (
        <Pressable style={styles.bookingBar} onPress={() => router.push("/bookings")}>
          <Ionicons name="calendar-outline" size={18} color={colors.text} />
          <Text style={styles.bookingText} numberOfLines={1}>{describeBooking(booking, t, format)}</Text>
          <Text style={styles.bookingStatus}>{t(`bookings.${booking.status}`)}</Text>
        </Pressable>
      ) : null}

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={0}>
        <FlatList
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.messagesList}
          ListHeaderComponent={
            <Text style={styles.notice}>
              {t("messages.notice")}
            </Text>
          }
          renderItem={({ item }) => {
            const me = item.sender === "me";
            const ai = item.sender === "ai";
            return (
              <View style={[styles.messageRow, me && styles.messageRowMe]}>
                {!me ? <Avatar name={ai ? "Zouza" : name} size={28} style={{ marginEnd: spacing.sm, backgroundColor: ai ? colors.primary : colors.text }} /> : null}
                <View style={[styles.bubble, me ? styles.bubbleMe : ai ? styles.bubbleAi : styles.bubbleThem]}>
                  {ai ? (
                    <View style={styles.aiLabelRow}>
                      <ZMark size={10} color={colors.primaryDark} />
                      <Text style={styles.aiLabel}>Zouza</Text>
                    </View>
                  ) : null}
                  <Text style={me ? styles.bubbleTextMe : styles.bubbleText}>{item.text}</Text>
                </View>
              </View>
            );
          }}
        />

        {error || problem ? <Text style={styles.notice} accessibilityRole="alert">{error ?? t(problem!)}</Text> : null}

        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            placeholder={t("messages.placeholder")}
            placeholderTextColor={colors.textSecondary}
            value={input}
            onChangeText={setInput}
            onSubmitEditing={send}
            returnKeyType="send"
          />
          <Pressable style={[styles.sendButton, !input.trim() && styles.sendIdle]} onPress={send} disabled={!input.trim()} accessibilityRole="button" accessibilityLabel={t("sheet.send")}>
            <Ionicons name="arrow-up" size={20} color={colors.white} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      {conversation ? (
        <ReportSheet
          visible={reportOpen}
          onClose={() => setReportOpen(false)}
          target={{ type: "user", id: conversation.other_user_id }}
          personId={conversation.other_user_id}
          onBlocked={() => router.replace("/(tabs)/messages")}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.sm, paddingVertical: spacing.sm,
    borderBottomWidth: 1, borderBottomColor: colors.divider,
  },
  headerCenter: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center" },
  headerTitle: { ...typography.smallBold, color: colors.text },
  headerSubtitle: { ...typography.micro, color: colors.textSecondary },
  bookingBar: {
    flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm + 2,
    backgroundColor: colors.bgSecondary, borderBottomWidth: 1, borderBottomColor: colors.divider,
  },
  bookingText: { ...typography.smallMedium, color: colors.text, flex: 1 },
  bookingStatus: { ...typography.microBold, color: colors.textSecondary },
  notice: { ...typography.micro, color: colors.textSecondary, textAlign: "center", marginBottom: spacing.md, paddingHorizontal: spacing.lg },
  messagesList: { padding: spacing.lg, gap: spacing.sm },
  messageRow: { flexDirection: "row", alignItems: "flex-end", maxWidth: "85%" },
  messageRowMe: { alignSelf: "flex-end" },
  bubble: { paddingVertical: spacing.sm + 2, paddingHorizontal: spacing.md, borderRadius: radius.lg + 2 },
  bubbleThem: { backgroundColor: colors.bgSecondary, borderBottomStartRadius: radius.xs },
  bubbleAi: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderBottomStartRadius: radius.xs },
  bubbleMe: { backgroundColor: colors.primary, borderBottomEndRadius: radius.xs },
  aiLabelRow: { flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 2 },
  aiLabel: { ...typography.microBold, color: colors.primaryDark },
  bubbleText: { ...typography.body, fontSize: 15, lineHeight: 21, color: colors.text },
  bubbleTextMe: { ...typography.body, fontSize: 15, lineHeight: 21, color: colors.white },
  inputRow: {
    flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2,
    borderTopWidth: 1, borderTopColor: colors.divider, backgroundColor: colors.white,
  },
  input: {
    flex: 1, height: 44, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill,
    paddingHorizontal: spacing.md, color: colors.text, ...typography.body, fontSize: 15,
  },
  sendButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  sendIdle: { backgroundColor: colors.textTertiary },
});
