import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, radius, spacing, typography } from "../../constants/theme";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { TextField } from "../ui/TextField";
import { useT } from "../../lib/i18n/native";
import {
  AMENITY_ACCESS,
  AMENITY_KINDS,
  FEE_PERIODS,
  isRentalMode,
  moveInBreakdown,
  rentToOwnSummary,
  type Amenity,
  type RentToOwn,
} from "../../lib/listings/details";
import { CURRENCIES, type DetailsValue } from "../../lib/listings/draft";
import { dismissAmenity } from "../../lib/listings/edit";
import { AmountField, CheckRow, Choice, CountField, FieldLabel, FormSection, Notice, ownWords, useRow } from "./fields";
import { MoveInTable, RentToOwnTable } from "./MoneyTables";

interface DetailsEditorProps {
  value: DetailsValue;
  onChange: (next: DetailsValue) => void;
  mode: string;
  rent: number | null;
  onRentChange: (rent: number | null) => void;
  /** As evaluated: includes amenities the owner's own text mentions, still without an answer. */
  amenities: Amenity[];
}

/** Amenities, other details, rental conditions, occupancy and rent-to-own: the same form in the wizard and the dashboard. */
export function DetailsEditor({ value, onChange, mode, rent, onRentChange, amenities }: DetailsEditorProps) {
  const t = useT();
  const rental = isRentalMode(mode);
  const patch = (p: Partial<DetailsValue>) => onChange({ ...value, ...p });
  return (
    <View>
      <FormSection title={t("amenities.title")} hint={t("amenities.hint")}>
        {amenities.length === 0 ? <Text style={styles.muted}>{t("amenities.none")}</Text> : null}
        {amenities.map((a, i) => (
          <AmenityCard
            key={`${a.kind}-${i}`}
            amenity={a}
            currency={value.currency}
            onChange={(next) => patch({ amenities: amenities.map((x, j) => (j === i ? next : x)) })}
            onRemove={() => onChange(dismissAmenity({ ...value, amenities }, a))}
          />
        ))}
        <FieldLabel>{t("amenities.add")}</FieldLabel>
        <Choice
          label={t("amenities.add")}
          value={null}
          options={AMENITY_KINDS.map((k) => ({ value: k, label: `+ ${t(`amenity.${k}`)}` }))}
          onChange={(kind) => patch({ amenities: [...amenities, { kind, access: null }] })}
        />
      </FormSection>

      <FormSection title={t("otherDetails.title")} hint={t("otherDetails.hint")}>
        <TextField
          label={t("otherDetails.title")}
          value={value.other_details}
          onChangeText={(v) => patch({ other_details: v })}
          placeholder={t("otherDetails.placeholder")}
          multiline
          maxLength={4000}
          style={ownWords}
        />
      </FormSection>

      {rental ? <RentalSection value={value} patch={patch} rent={rent} onRentChange={onRentChange} /> : null}

      {rental ? (
        <FormSection title={t("occupancy.title")} hint={t("occupancy.hint")}>
          {!value.max_occupants ? <Notice tone="attention">{t("confirm.maxOccupants")}</Notice> : null}
          <CountField label={t("occupancy.label")} value={value.max_occupants} max={50} onChange={(n) => patch({ max_occupants: n || null })} />
        </FormSection>
      ) : null}

      {mode === "rent" && value.rent_to_own ? (
        <RentToOwnSection terms={value.rent_to_own} onChange={(rent_to_own) => patch({ rent_to_own })} rent={rent} currency={value.currency} />
      ) : null}
    </View>
  );
}

function AmenityCard({ amenity, currency, onChange, onRemove }: { amenity: Amenity; currency: string; onChange: (a: Amenity) => void; onRemove: () => void }) {
  const t = useT();
  const row = useRow();
  const name = amenity.kind === "other" ? amenity.label || t("amenity.other") : t(`amenity.${amenity.kind}`);
  return (
    <View style={[styles.card, !amenity.access && styles.cardOpen]}>
      <View style={[styles.cardHead, row]}>
        <Text style={styles.cardTitle}>{name}</Text>
        <IconButton icon="trash-outline" variant="plain" accessibilityLabel={`${t("common.remove")}: ${name}`} onPress={onRemove} />
      </View>
      {!amenity.access ? <Notice tone="attention">{t(`confirm.amenityAccess.${amenity.kind}`, { name })}</Notice> : null}
      {amenity.kind === "other" ? (
        <TextField label={t("amenities.otherName")} value={amenity.label ?? ""} onChangeText={(label) => onChange({ ...amenity, label })} maxLength={80} style={ownWords} />
      ) : null}
      <FieldLabel>{t("amenities.access")}</FieldLabel>
      <Choice
        label={t("amenities.access")}
        value={amenity.access}
        options={AMENITY_ACCESS.map((a) => ({ value: a, label: t(`access.${a}`) }))}
        onChange={(access) => onChange({ ...amenity, access })}
      />
      {amenity.access === "other" || amenity.access_note !== undefined ? (
        <TextField label={t("amenities.accessNote")} value={amenity.access_note ?? ""} onChangeText={(access_note) => onChange({ ...amenity, access_note })} multiline maxLength={600} style={ownWords} />
      ) : null}
      <TextField
        label={`${t("amenities.conditions")} (${t("common.optional")})`}
        value={amenity.conditions ?? ""}
        onChangeText={(conditions) => onChange({ ...amenity, conditions })}
        maxLength={600}
        style={ownWords}
      />
      <AmountField
        label={`${t("amenities.fee")}, ${currency} (${t("common.optional")})`}
        value={amenity.fee?.amount ?? null}
        onChange={(n) => onChange({ ...amenity, fee: n ? { amount: n, period: amenity.fee?.period ?? "month" } : null })}
      />
      {amenity.fee ? (
        <Choice
          label={t("amenities.fee")}
          value={amenity.fee.period}
          options={FEE_PERIODS.map((p) => ({ value: p, label: t(`fee.${p}`) }))}
          onChange={(period) => onChange({ ...amenity, fee: { amount: amenity.fee!.amount, period } })}
        />
      ) : null}
    </View>
  );
}

function RentalSection({
  value,
  patch,
  rent,
  onRentChange,
}: {
  value: DetailsValue;
  patch: (p: Partial<DetailsValue>) => void;
  rent: number | null;
  onRentChange: (rent: number | null) => void;
}) {
  const t = useT();
  const row = useRow();
  // The owner declares a set of charges, not whatever they become later: changing an amount undoes it.
  const change = (p: Partial<DetailsValue>) => patch({ ...p, rental_conditions_declared: false });
  const breakdown = moveInBreakdown({
    currency: value.currency,
    rent,
    utilities_monthly: value.utilities_monthly,
    deposit: value.deposit,
    advance_rent_months: value.advance_rent_months,
    advance_includes_first_month: value.advance_includes_first_month,
    upfront_charges: value.upfront_charges,
    option_fee: value.rent_to_own?.option_fee,
  });
  const optional = (key: string) => `${t(key)}, ${value.currency} (${t("common.optional")})`;
  const setCharge = (at: number, p: Partial<DetailsValue["upfront_charges"][number]>) =>
    change({ upfront_charges: value.upfront_charges.map((c, i) => (i === at ? { ...c, ...p } : c)) });
  return (
    <FormSection title={t("rental.title")} hint={t("rental.hint")}>
      <FieldLabel>{t("rental.currency")}</FieldLabel>
      <Choice label={t("rental.currency")} value={value.currency} options={CURRENCIES.map((c) => ({ value: c as string, label: c }))} onChange={(currency) => change({ currency })} />
      <AmountField
        label={`${t("rental.rent")}, ${value.currency}`}
        value={rent}
        onChange={(n) => {
          onRentChange(n);
          change({});
        }}
      />
      <AmountField label={`${t("rental.deposit")}, ${value.currency}`} value={value.deposit} onChange={(deposit) => change({ deposit })} />
      <AmountField label={optional("rental.utilities")} value={value.utilities_monthly} onChange={(utilities_monthly) => change({ utilities_monthly })} />
      <CountField label={t("rental.advance")} value={value.advance_rent_months} max={24} onChange={(advance_rent_months) => change({ advance_rent_months })} />
      {value.advance_rent_months ? (
        <CheckRow label={t("rental.advanceIncludesFirst")} checked={value.advance_includes_first_month} onChange={(advance_includes_first_month) => change({ advance_includes_first_month })} />
      ) : null}

      <FieldLabel>{t("rental.charges")}</FieldLabel>
      {value.upfront_charges.map((c, i) => (
        <View key={i} style={[styles.charge, row]}>
          <TextField label={t("rental.chargeLabel")} value={c.label} onChangeText={(label) => setCharge(i, { label })} maxLength={80} containerStyle={styles.chargeName} style={ownWords} />
          <AmountField label={value.currency} value={c.amount || null} onChange={(n) => setCharge(i, { amount: n ?? 0 })} containerStyle={styles.chargeAmount} />
          <IconButton
            icon="trash-outline"
            variant="plain"
            accessibilityLabel={`${t("common.remove")}: ${c.label || t("rental.chargeLabel")}`}
            onPress={() => change({ upfront_charges: value.upfront_charges.filter((_, j) => j !== i) })}
            style={styles.chargeRemove}
          />
        </View>
      ))}
      <Button label={t("rental.addCharge")} variant="outline" size="sm" icon="add" onPress={() => change({ upfront_charges: [...value.upfront_charges, { label: "", amount: 0 }] })} style={styles.add} />

      <TextField
        label={`${t("rental.conditions")} (${t("common.optional")})`}
        value={value.rental_conditions}
        onChangeText={(rental_conditions) => patch({ rental_conditions })}
        placeholder={t("rental.conditionsPlaceholder")}
        multiline
        maxLength={4000}
        style={ownWords}
      />

      <MoveInTable breakdown={breakdown} />
      <Problems keys={breakdown.problems} />
      <CheckRow label={t("rental.declare")} checked={value.rental_conditions_declared} attention onChange={(rental_conditions_declared) => patch({ rental_conditions_declared })} />
      <Text style={styles.small}>{t("rental.marketNote")}</Text>
    </FormSection>
  );
}

type CreditMode = "full" | "percent" | "amount";

function RentToOwnSection({ terms, onChange, rent, currency }: { terms: RentToOwn; onChange: (terms: RentToOwn) => void; rent: number | null; currency: string }) {
  const t = useT();
  const { credit } = terms;
  // Nothing is filled in until the owner says how much counts: there is no usual share to assume.
  // `picked` remembers which field to show while it is still empty.
  const [picked, setPicked] = useState<CreditMode | null>(null);
  const mode: CreditMode | null = credit.type === "full" ? "full" : credit.monthly_amount !== undefined ? "amount" : credit.percent !== undefined ? "percent" : picked === "full" ? null : picked;
  const summary = rentToOwnSummary(rent, terms);
  return (
    <FormSection title={t("rto.title")} hint={t("listingType.rentToOwn.hint")}>
      <CountField label={t("rto.term")} value={terms.term_months || null} max={240} onChange={(n) => onChange({ ...terms, term_months: n ?? 0 })} />
      <AmountField label={`${t("rto.price")}, ${currency}`} value={terms.purchase_price || null} onChange={(n) => onChange({ ...terms, purchase_price: n ?? 0 })} />
      <FieldLabel>{t("rto.credit")}</FieldLabel>
      <Choice
        label={t("rto.credit")}
        value={mode}
        options={(["full", "percent", "amount"] as const).map((m) => ({ value: m, label: t(`rto.credit.${m}`) }))}
        onChange={(m) => {
          setPicked(m);
          if (m !== mode) onChange({ ...terms, credit: { type: m === "full" ? "full" : "partial" } });
        }}
      />
      {mode === "percent" ? <CountField label={`${t("rto.percent")} (%)`} value={credit.percent ?? null} max={100} onChange={(n) => onChange({ ...terms, credit: { type: "partial", percent: n ?? undefined } })} /> : null}
      {mode === "amount" ? <AmountField label={`${t("rto.amount")}, ${currency}`} value={credit.monthly_amount ?? null} onChange={(n) => onChange({ ...terms, credit: { type: "partial", monthly_amount: n ?? undefined } })} /> : null}
      <AmountField label={`${t("rto.optionFee")}, ${currency} (${t("common.optional")})`} value={terms.option_fee ?? null} onChange={(n) => onChange({ ...terms, option_fee: n ?? undefined })} />
      {terms.option_fee ? <CheckRow label={t("rto.optionFeeCredited")} checked={terms.option_fee_credited === true} onChange={(option_fee_credited) => onChange({ ...terms, option_fee_credited })} /> : null}
      <TextField
        label={t("rto.conditions")}
        value={terms.conditions ?? ""}
        onChangeText={(conditions) => onChange({ ...terms, conditions })}
        placeholder={t("rto.conditionsPlaceholder")}
        multiline
        maxLength={2000}
        style={ownWords}
      />
      {summary.problems.length === 0 ? <RentToOwnTable summary={summary} currency={currency} /> : <Problems keys={summary.problems} />}
      <Notice>{t("rto.review")}</Notice>
    </FormSection>
  );
}

function Problems({ keys }: { keys: string[] }) {
  const t = useT();
  return keys.map((key) => (
    <Text key={key} style={styles.problem}>
      {t(key)}
    </Text>
  ));
}

const styles = StyleSheet.create({
  muted: { ...typography.small, color: colors.textSecondary, marginBottom: spacing.md },
  small: { ...typography.micro, color: colors.textSecondary },
  problem: { ...typography.small, color: colors.error, marginBottom: spacing.sm },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, padding: spacing.md, marginBottom: spacing.md },
  cardOpen: { borderColor: colors.error },
  cardHead: { alignItems: "center", justifyContent: "space-between", marginBottom: spacing.sm },
  cardTitle: { ...typography.bodyBold, color: colors.text, flex: 1 },
  charge: { gap: spacing.sm, alignItems: "flex-start" },
  chargeName: { flex: 1 },
  chargeAmount: { width: 104 },
  chargeRemove: { marginTop: 12 },
  add: { alignSelf: "flex-start", marginBottom: spacing.md },
});
