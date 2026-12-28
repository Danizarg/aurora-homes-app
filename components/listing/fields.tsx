import { useState, type PropsWithChildren } from "react";
import { StyleSheet, Text, View, type TextStyle, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "../../constants/theme";
import { PressableScale } from "../ui/PressableScale";
import { TextField } from "../ui/TextField";
import { laidOutRtl } from "../../lib/i18n/direction";
import { useLocale } from "../../lib/i18n/native";
import { amountText, parseAmount, latinDigits } from "../../lib/listings/amounts";
import { haptic } from "../../lib/ui/haptics";

/** Owners' own words read in the direction of the language they were written in. */
export const ownWords: TextStyle = { writingDirection: "auto" };

/** A row that starts on the reader's side: mirrored by the app itself, or by hand until it has restarted. */
export function useRow(): ViewStyle {
  return { flexDirection: useLocale().isRtl !== laidOutRtl() ? "row-reverse" : "row" };
}

/** One titled block of the details editor. */
export function FormSection({ title, hint, children }: PropsWithChildren<{ title: string; hint?: string }>) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

export function FieldLabel({ children }: { children: string }) {
  return <Text style={styles.label}>{children}</Text>;
}

interface AmountFieldProps {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  helper?: string;
  containerStyle?: ViewStyle;
}

/**
 * An amount of money. What the owner types stays on screen as typed; only when the value changes
 * from outside (an answer given by voice) is the text replaced.
 */
export function AmountField({ label, value, onChange, helper, containerStyle }: AmountFieldProps) {
  const [text, setText] = useState(amountText(value));
  return (
    <TextField
      label={label}
      helper={helper}
      containerStyle={containerStyle}
      value={parseAmount(text) === value ? text : amountText(value)}
      onChangeText={(v) => {
        setText(v);
        onChange(parseAmount(v));
      }}
      keyboardType="decimal-pad"
      maxLength={14}
    />
  );
}

interface CountFieldProps extends AmountFieldProps {
  max: number;
  error?: string;
}

/** A whole number from 0 to `max`; more digits than that are not accepted. */
export function CountField({ label, value, onChange, max, helper, error, containerStyle }: CountFieldProps) {
  return (
    <TextField
      label={label}
      helper={helper}
      error={error}
      containerStyle={containerStyle}
      value={amountText(value)}
      onChangeText={(v) => {
        const digits = latinDigits(v).replace(/[^0-9]/g, "");
        if (digits === "") onChange(null);
        else if (Number(digits) <= max) onChange(Number(digits));
      }}
      keyboardType="number-pad"
    />
  );
}

interface ChoiceProps<T extends string> {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
}

/** Pick one: pills that wrap, dark when chosen. */
export function Choice<T extends string>({ label, options, value, onChange }: ChoiceProps<T>) {
  const row = useRow();
  return (
    <View style={[styles.choices, row]} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <PressableScale
            key={o.value}
            pressedScale={0.95}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={o.label}
            style={[styles.choice, on && styles.choiceOn]}
            onPress={() => {
              haptic.select();
              onChange(o.value);
            }}
          >
            <Text style={[styles.choiceText, on && styles.choiceTextOn]}>{o.label}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

/** A statement the owner ticks. `attention` outlines one that is still needed. */
export function CheckRow({ label, checked, onChange, attention }: { label: string; checked: boolean; onChange: (checked: boolean) => void; attention?: boolean }) {
  const row = useRow();
  return (
    <PressableScale
      pressedScale={0.98}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      style={[styles.check, row, attention && !checked && styles.checkAttention]}
      onPress={() => {
        haptic.select();
        onChange(!checked);
      }}
    >
      <Ionicons name={checked ? "checkbox" : "square-outline"} size={22} color={checked ? colors.text : colors.textSecondary} />
      <Text style={styles.checkText}>{label}</Text>
    </PressableScale>
  );
}

/** A quiet notice with a warning mark: something the owner or reader should know. */
export function Notice({ children, tone = "muted" }: { children: string; tone?: "muted" | "attention" }) {
  const row = useRow();
  return (
    <View style={[styles.notice, row, tone === "attention" && styles.noticeAttention]}>
      <Ionicons name="alert-circle-outline" size={18} color={tone === "attention" ? colors.error : colors.textSecondary} />
      <Text style={[styles.noticeText, tone === "attention" && { color: colors.text }]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.lg },
  sectionTitle: { ...typography.h3, color: colors.text },
  hint: { ...typography.small, color: colors.textSecondary, marginTop: spacing.xs },
  sectionBody: { marginTop: spacing.md },
  label: { ...typography.smallMedium, color: colors.text, marginBottom: spacing.sm },
  choices: { flexWrap: "wrap", marginBottom: spacing.sm },
  choice: {
    minHeight: 44, justifyContent: "center", paddingHorizontal: spacing.md, marginEnd: spacing.sm, marginBottom: spacing.sm,
    borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white,
  },
  choiceOn: { backgroundColor: colors.text, borderColor: colors.text },
  choiceText: { ...typography.smallMedium, color: colors.text },
  choiceTextOn: { color: colors.white },
  check: { alignItems: "center", gap: spacing.sm, minHeight: 44, paddingVertical: spacing.sm, marginBottom: spacing.md },
  checkAttention: { borderWidth: 1, borderColor: colors.error, borderRadius: radius.sm, paddingHorizontal: spacing.sm },
  checkText: { ...typography.small, color: colors.text, flex: 1 },
  notice: { gap: spacing.sm, alignItems: "flex-start", padding: spacing.md, borderRadius: radius.sm, backgroundColor: colors.bgSecondary, marginBottom: spacing.md },
  noticeAttention: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.error },
  noticeText: { ...typography.small, color: colors.textSecondary, flex: 1 },
});
