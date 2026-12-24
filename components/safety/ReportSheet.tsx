import { useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "../../constants/theme";
import { Button } from "../ui/Button";
import { PressableScale } from "../ui/PressableScale";
import { ScreenHeader } from "../ui/ScreenHeader";
import { useSession } from "../../lib/auth/session";
import { blockUser, fileReport, type ReportReason, type ReportTarget } from "../../lib/supabase/social";
import { invalidateRemoteListings } from "../../lib/search/service";

const reasons: { value: ReportReason; label: string }[] = [
  { value: "scam", label: "It looks like a scam" },
  { value: "offensive", label: "Offensive or abusive" },
  { value: "inappropriate_photos", label: "Inappropriate photos" },
  { value: "wrong_info", label: "The information is wrong" },
  { value: "spam", label: "Spam" },
  { value: "other", label: "Something else" },
];

interface ReportSheetProps {
  visible: boolean;
  onClose: () => void;
  /** What is being reported. */
  target: { type: ReportTarget; id: string };
  /** The person behind it, offered for blocking. */
  personId?: string;
  /** Called after blocking, so the screen can leave content that is now hidden. */
  onBlocked?: () => void;
}

/** Report a home or a person, and block them: both reachable from the screen that shows their content. */
export function ReportSheet(props: ReportSheetProps) {
  return (
    <Modal visible={props.visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={props.onClose}>
      {/* Mounted only while open, so every report starts from a blank form. */}
      {props.visible ? <ReportForm {...props} /> : null}
    </Modal>
  );
}

function ReportForm({ onClose, target, personId, onBlocked }: ReportSheetProps) {
  const session = useSession();
  const me = session.status === "signedIn" ? session.userId : null;
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    if (!me || !reason) return;
    setBusy(true);
    setError(null);
    const result = await fileReport(me, { type: target.type, id: target.id, reason, details: details.trim() });
    setBusy(false);
    if (result.ok) setSent(true);
    else setError(result.message);
  }

  async function block() {
    if (!me || !personId) return;
    if (!confirmBlock) return setConfirmBlock(true);
    setBusy(true);
    const result = await blockUser(me, personId);
    setBusy(false);
    if (!result.ok) return setError(result.message);
    invalidateRemoteListings();
    onClose();
    onBlocked?.();
  }

  return (
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <ScreenHeader title="Report" leading="close" onLeading={onClose} />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          {!me ? (
            <>
              <Text style={styles.body}>Log in to report or block. You can also write to info@zouza.ai.</Text>
              <Button label="Log in" variant="dark" onPress={() => { onClose(); router.push("/auth/login"); }} style={styles.gap} />
            </>
          ) : sent ? (
            <>
              <Text style={styles.heading}>Thank you</Text>
              <Text style={styles.body}>We review every report within 24 hours and remove content that breaks our terms.</Text>
              <Button label="Done" variant="dark" onPress={onClose} style={styles.gap} />
            </>
          ) : (
            <>
              <Text style={styles.heading}>What is wrong?</Text>
              {reasons.map((r) => (
                <PressableScale key={r.value} pressedScale={0.98} accessibilityRole="radio" accessibilityState={{ selected: reason === r.value }} style={styles.row} onPress={() => setReason(r.value)}>
                  <Text style={styles.body}>{r.label}</Text>
                  <Ionicons name={reason === r.value ? "radio-button-on" : "radio-button-off"} size={20} color={colors.text} />
                </PressableScale>
              ))}
              <TextInput style={styles.details} value={details} onChangeText={setDetails} placeholder="Anything we should know? (optional)" placeholderTextColor={colors.textTertiary} multiline maxLength={2000} />
              <Button label="Send report" variant="dark" disabled={!reason} loading={busy} onPress={send} style={styles.gap} />
            </>
          )}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          {me && personId && personId !== me ? (
            <View style={styles.block}>
              <Text style={styles.muted}>
                {confirmBlock ? "You won't see each other's homes or messages any more." : "Blocking hides you from each other."}
              </Text>
              <Button label={confirmBlock ? "Yes, block this person" : "Block this person"} variant="outline" disabled={busy} onPress={block} style={styles.gap} />
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.white },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  heading: { ...typography.h2, color: colors.text, marginBottom: spacing.sm },
  body: { ...typography.body, color: colors.text, flexShrink: 1 },
  muted: { ...typography.small, color: colors.textSecondary },
  error: { ...typography.small, color: colors.error, marginTop: spacing.md },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  details: { ...typography.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, padding: spacing.md, minHeight: 90, marginTop: spacing.md, textAlignVertical: "top" },
  gap: { marginTop: spacing.md },
  block: { marginTop: spacing.xl },
});
