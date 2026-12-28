import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "../../constants/theme";
import { Button } from "../ui/Button";
import { TextField } from "../ui/TextField";
import { useT } from "../../lib/i18n/native";
import type { Confirmation } from "../../lib/listings/details";
import { FormSection, ownWords, useRow } from "./fields";

interface ConfirmationsPanelProps {
  confirmations: Confirmation[];
  /** The owner answered, confirmed or reopened one question. */
  onRespond: (c: Confirmation) => void;
}

/** Zouza's questions about anything unclear or contradictory: answer, check the answer, confirm it. */
export function ConfirmationsPanel({ confirmations, onRespond }: ConfirmationsPanelProps) {
  const t = useT();
  const shown = confirmations.filter((c) => !c.key.startsWith("amenity_absent:"));
  if (shown.length === 0) return null;
  return (
    <FormSection title={t("confirm.title")} hint={t("confirm.hint")}>
      {shown.map((c) => (
        <QuestionCard key={c.key} confirmation={c} onRespond={onRespond} />
      ))}
    </FormSection>
  );
}

function QuestionCard({ confirmation: c, onRespond }: { confirmation: Confirmation; onRespond: (c: Confirmation) => void }) {
  const t = useT();
  const row = useRow();
  const [draft, setDraft] = useState(c.answer ?? "");
  // Kept with the answer, in the words and language the owner saw.
  const question = c.question ?? t(c.message, c.params);
  const confirmed = c.status === "confirmed";
  return (
    <View style={[styles.card, !confirmed && styles.cardOpen]}>
      <Text style={styles.question}>{question}</Text>
      <Text style={styles.status}>{t(`confirm.status.${c.status}`)}</Text>
      {confirmed ? (
        <View style={[styles.answerRow, row]}>
          <Ionicons name="checkmark-circle" size={18} color={colors.success} />
          <Text style={[styles.answer, ownWords]}>{c.answer}</Text>
          <Button label={t("confirm.change")} variant="link" onPress={() => onRespond({ ...c, status: "answered" })} />
        </View>
      ) : (
        <>
          <TextField label={t("confirm.answer")} value={draft} onChangeText={setDraft} maxLength={1000} style={ownWords} containerStyle={styles.field} />
          {c.status === "answered" && draft === c.answer ? <Text style={styles.status}>{t("confirm.reviewHint")}</Text> : null}
          <View style={[styles.actions, row]}>
            <Button
              label={t("confirm.saveAnswer")}
              variant="outline"
              size="sm"
              disabled={!draft.trim() || draft === c.answer}
              onPress={() => {
                setDraft(draft.trim());
                onRespond({ ...c, question, answer: draft.trim(), status: "answered" });
              }}
            />
            <Button label={t("confirm.confirm")} variant="dark" size="sm" disabled={c.status !== "answered" || draft !== c.answer} onPress={() => onRespond({ ...c, question, status: "confirmed" })} />
          </View>
        </>
      )}
    </View>
  );
}

/** Why this home can't go live yet, in the reader's language. Nothing when it can. */
export function BlockersNotice({ blockers, onFix }: { blockers: string[]; onFix?: () => void }) {
  const t = useT();
  const row = useRow();
  if (blockers.length === 0) return null;
  return (
    <View style={[styles.card, styles.cardOpen]} accessibilityRole="alert">
      <Text style={styles.question}>{t("publish.blocked.title")}</Text>
      {blockers.map((b) => (
        <View key={b} style={[styles.blocker, row]}>
          <Ionicons name="alert-circle-outline" size={18} color={colors.error} />
          <Text style={styles.blockerText}>{t(`publish.blocked.${b}`)}</Text>
        </View>
      ))}
      {onFix ? <Button label={t("publish.answerQuestions")} variant="outline" size="sm" onPress={onFix} style={styles.fix} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, padding: spacing.md, marginBottom: spacing.md },
  cardOpen: { borderColor: colors.error },
  question: { ...typography.bodyBold, color: colors.text },
  status: { ...typography.micro, color: colors.textSecondary, marginTop: spacing.xs },
  field: { marginTop: spacing.md, marginBottom: spacing.sm },
  answerRow: { alignItems: "center", gap: spacing.sm, marginTop: spacing.sm },
  answer: { ...typography.small, color: colors.text, flex: 1 },
  actions: { gap: spacing.sm, marginTop: spacing.sm, flexWrap: "wrap" },
  blocker: { gap: spacing.sm, marginTop: spacing.sm, alignItems: "flex-start" },
  blockerText: { ...typography.small, color: colors.text, flex: 1 },
  fix: { alignSelf: "flex-start", marginTop: spacing.md },
});
