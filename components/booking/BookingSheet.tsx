import { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, shadow, spacing, typography } from "../../constants/theme";
import { Button } from "../ui/Button";
import { ScreenHeader } from "../ui/ScreenHeader";
import { Calendar, type DateRange } from "./Calendar";
import { blockedDaysFrom, bookingCopy, bookingKindFor, describeBooking, earliestDate, formatDay, nightsBetween } from "../../lib/booking/dates";
import { useSession } from "../../lib/auth/session";
import { fetchBusyRanges, openConversation, requestViewing, sendMessage } from "../../lib/supabase/social";
import { useT } from "../../lib/i18n/native";
import { useFormat } from "../../lib/i18n/useFormat";
import { haptic } from "../../lib/ui/haptics";
import type { BookingRequest, Listing } from "../../types";

interface BookingSheetProps {
  listing: Listing;
  visible: boolean;
  onClose: () => void;
  /** Called with the sent request and the conversation about it, if one could be opened. */
  onSubmitted: (booking: BookingRequest, conversationId: string | null) => void;
}

/**
 * Airbnb's "Select dates" sheet: calendar on top, guests + optional note,
 * sticky footer with the chosen dates and the request button. Stays pick a
 * range; rentals pick a move-in day; sales pick a viewing day.
 */
export function BookingSheet({ listing, visible, onClose, onSubmitted }: BookingSheetProps) {
  const t = useT();
  const format = useFormat();
  const kind = bookingKindFor(listing);
  const copy = bookingCopy[kind];
  const [range, setRange] = useState<DateRange>({});
  const [guests, setGuests] = useState(2);
  const [note, setNote] = useState("");
  const [blocked, setBlocked] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const session = useSession();
  const me = session.status === "signedIn" ? session.userId : null;

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    fetchBusyRanges(listing.id).then((taken) => {
      if (cancelled) return;
      setRange({});
      setNote("");
      setError(null);
      const asBookings = taken.map((t) => ({ listing_id: listing.id, kind: "stay", start_date: t.start, end_date: t.end, status: "confirmed" }) as BookingRequest);
      setBlocked(blockedDaysFrom(asBookings, listing.id));
    });
    return () => {
      cancelled = true;
    };
  }, [visible, listing.id]);

  const complete = kind === "stay" ? !!range.start && !!range.end : !!range.start;
  const nights = range.start && range.end ? nightsBetween(range.start, range.end) : 0;
  const monthly = listing.price_monthly ?? 0;
  const stayEstimate = kind === "stay" && nights > 0 ? Math.round((monthly / 30) * nights) : null;

  function summary() {
    if (!range.start) return copy.title;
    if (kind === "stay") return range.end ? `${formatDay(range.start, format)} – ${formatDay(range.end, format)} · ${format.count("count.nights", nights)}` : t("booking.checkout", { date: formatDay(range.start, format) });
    return formatDay(range.start, format, true);
  }

  async function submit() {
    if (!complete || !range.start || !me) return;
    setSubmitting(true);
    setError(null);
    const sent = await requestViewing(me, listing, {
      kind,
      start: range.start,
      end: kind === "stay" ? range.end : undefined,
      guests: kind === "stay" ? guests : undefined,
      note: note.trim() || undefined,
    });
    if (!sent.ok) {
      setSubmitting(false);
      return setError(sent.message);
    }
    const booking = sent.data;
    const intro =
      kind === "stay"
        ? t("booking.message.stay", { title: listing.title, guests: format.count("count.guests", guests), dates: describeBooking(booking, t, format) })
        : t(`booking.message.${kind}`, { title: listing.title, date: formatDay(range.start, format, true) });
    // The request is in; the chat message is a courtesy on top of it.
    const thread = await openConversation(me, listing);
    if (thread.ok) await sendMessage(me, thread.data, note.trim() ? `${intro}\n\n${note.trim()}` : intro);
    setSubmitting(false);
    haptic.success();
    onSubmitted(booking, thread.ok ? thread.data : null);
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <ScreenHeader title={copy.title} leading="close" onLeading={onClose} />
        <View style={styles.body}>
          <Text style={styles.hint}>{copy.hint}</Text>
          <View style={{ flex: 1 }}>
            <Calendar
              mode={kind === "stay" ? "range" : "single"}
              value={range}
              onChange={setRange}
              blocked={blocked}
              minDate={earliestDate(listing)}
            />
          </View>

          {kind === "stay" ? (
            <View style={styles.row}>
              <View>
                <Text style={styles.rowTitle}>{t("booking.guests")}</Text>
                <Text style={styles.rowBody}>{t("booking.guests.max", { n: format.number(listing.bedrooms * 2) })}</Text>
              </View>
              <View style={styles.stepper}>
                <Pressable accessibilityRole="button" accessibilityLabel={t("app.less", { what: t("booking.guests") })} hitSlop={6} onPress={() => setGuests((g) => Math.max(1, g - 1))} style={[styles.stepButton, guests === 1 && styles.stepDisabled]} disabled={guests === 1}>
                  <Ionicons name="remove" size={18} color={colors.textSecondary} />
                </Pressable>
                <Text style={styles.stepValue}>{format.number(guests)}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={t("app.more", { what: t("booking.guests") })} hitSlop={6} onPress={() => setGuests((g) => Math.min(listing.bedrooms * 2, g + 1))} style={styles.stepButton}>
                  <Ionicons name="add" size={18} color={colors.textSecondary} />
                </Pressable>
              </View>
            </View>
          ) : null}

          <TextInput
            style={styles.note}
            placeholder={t(kind === "viewing" ? "booking.note.viewing" : "booking.note")}
            placeholderTextColor={colors.textTertiary}
            value={note}
            onChangeText={setNote}
          />
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.footer}>
          <View style={{ flex: 1 }}>
            <Text style={styles.footerPrice}>
              <Text style={styles.footerAmount}>{format.listingPrice(listing)}</Text>
              {kind === "viewing" ? null : <Text style={styles.footerUnit}> {t("wiz.price.perMonth")}</Text>}
              {stayEstimate ? <Text style={styles.footerUnit}> · {t("booking.total", { price: format.price(stayEstimate, listing.currency) })}</Text> : null}
            </Text>
            <Text style={styles.footerDates} numberOfLines={1}>{summary()}</Text>
          </View>
          <Button label={copy.cta} onPress={submit} disabled={!complete} loading={submitting} style={{ minWidth: 150 }} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.white },
  body: { flex: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  hint: { ...typography.small, color: colors.textSecondary, marginBottom: spacing.md },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: spacing.md, borderTopWidth: 1, borderTopColor: colors.divider },
  rowTitle: { ...typography.bodyBold, color: colors.text },
  rowBody: { ...typography.small, color: colors.textSecondary },
  stepper: { flexDirection: "row", alignItems: "center" },
  stepButton: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: colors.textSecondary, alignItems: "center", justifyContent: "center" },
  stepDisabled: { opacity: 0.3 },
  stepValue: { ...typography.body, color: colors.text, width: 40, textAlign: "center" },
  note: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: spacing.md, height: 48,
    ...typography.small, color: colors.text, marginBottom: spacing.sm,
  },
  footer: {
    flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    borderTopWidth: 1, borderTopColor: colors.divider, backgroundColor: colors.white, ...shadow.bar,
  },
  footerPrice: {},
  error: { ...typography.small, color: colors.error, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  footerAmount: { ...typography.bodyBold, color: colors.text },
  footerUnit: { ...typography.small, color: colors.text },
  footerDates: { ...typography.small, color: colors.text, textDecorationLine: "underline", marginTop: 2 },
});
