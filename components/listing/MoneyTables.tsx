import { StyleSheet, Text, View } from "react-native";
import { colors, radius, spacing, typography } from "../../constants/theme";
import { useLocale, useT } from "../../lib/i18n/native";
import { formatMoney, type MoveInBreakdown, type RentToOwnSummary } from "../../lib/listings/details";
import { useRow } from "./fields";

function Row({ label, value, total }: { label: string; value: string; total?: boolean }) {
  const row = useRow();
  return (
    <View style={[styles.row, row, total && styles.totalRow]}>
      <Text style={[styles.label, total && styles.total]}>{label}</Text>
      <Text style={[styles.value, total && styles.total]}>{value}</Text>
    </View>
  );
}

/** Every charge at move-in and the one total. The first month's rent is only ever in it once. */
export function MoveInTable({ breakdown }: { breakdown: MoveInBreakdown }) {
  const t = useT();
  const { locale } = useLocale();
  if (breakdown.lines.length === 0) return null;
  const firstApart = breakdown.lines.some((l) => l.key === "first_rent");
  return (
    <View style={styles.table}>
      {breakdown.lines.map((l, i) => (
        <Row
          key={`${l.key}-${i}`}
          label={
            l.key === "charge"
              ? (l.label ?? "")
              : l.key === "advance_rent"
                ? t(!firstApart ? "moveIn.advance_rent_incl" : l.months === 1 ? "moveIn.advance_rent_one" : "moveIn.advance_rent", { months: l.months ?? 0 })
                : t(`moveIn.${l.key}`)
          }
          value={formatMoney(l.amount, breakdown.currency, locale)}
        />
      ))}
      <Row total label={t("moveIn.total")} value={formatMoney(breakdown.total, breakdown.currency, locale)} />
    </View>
  );
}

/** What the tenant pays, what of it counts toward the price, and what is left to pay at the end. */
export function RentToOwnTable({ summary, currency }: { summary: RentToOwnSummary; currency: string }) {
  const t = useT();
  const { locale } = useLocale();
  const money = (n: number) => formatMoney(n, currency, locale);
  return (
    <View style={styles.table}>
      <Row label={t("rto.monthlyRent")} value={money(summary.monthly_rent)} />
      <Row label={t("rto.monthlyCredit")} value={money(summary.monthly_credit)} />
      <Row label={t("rto.totalCredit", { months: summary.term_months })} value={money(summary.total_credit)} />
      {summary.option_fee > 0 ? <Row label={t(summary.option_fee_credited ? "rto.optionFeeLineCredited" : "rto.optionFeeLine")} value={money(summary.option_fee)} /> : null}
      <Row label={t("rto.purchasePrice")} value={money(summary.purchase_price)} />
      <Row total label={t("rto.remaining")} value={money(summary.remaining_balance)} />
    </View>
  );
}

const styles = StyleSheet.create({
  table: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: spacing.md, marginBottom: spacing.md },
  row: { justifyContent: "space-between", gap: spacing.md, paddingVertical: spacing.sm + 2 },
  totalRow: { borderTopWidth: 1, borderTopColor: colors.divider },
  label: { ...typography.small, color: colors.text, flex: 1 },
  value: { ...typography.smallMedium, color: colors.text },
  total: { ...typography.bodyBold },
});
