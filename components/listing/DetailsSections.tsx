import type { PropsWithChildren } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, typography } from "../../constants/theme";
import { Divider } from "../ui/Divider";
import { useLocale, useT } from "../../lib/i18n/native";
import { formatMoney, moveInBreakdown, rentToOwnSummary, type AmenityKind } from "../../lib/listings/details";
import type { Listing } from "../../types";
import { Notice, ownWords, useRow } from "./fields";
import { MoveInTable, RentToOwnTable } from "./MoneyTables";

// What people looking at a home see of its details: only what the owner stated. An amenity nobody
// said who may use says exactly that. Each section draws nothing when there is nothing to show, so
// homes from before these details look as they always did.

const ICONS: Record<AmenityKind, keyof typeof Ionicons.glyphMap> = {
  pool: "water",
  garden: "leaf-outline",
  gym: "barbell-outline",
  terrace: "sunny-outline",
  parking: "car-outline",
  other: "ellipse-outline",
};

function Section({ title, children }: PropsWithChildren<{ title: string }>) {
  return (
    <>
      <Text style={styles.title} accessibilityRole="header">{title}</Text>
      {children}
      <Divider />
    </>
  );
}

export function AmenitiesSection({ listing }: { listing: Listing }) {
  const t = useT();
  const { locale } = useLocale();
  const row = useRow();
  const amenities = listing.amenities ?? [];
  if (amenities.length === 0) return null;
  return (
    <Section title={t("amenities.title")}>
      {amenities.map((a, i) => (
        <View key={`${a.kind}-${i}`} style={[styles.amenity, row]}>
          <Ionicons name={ICONS[a.kind]} size={24} color={colors.text} />
          <View style={styles.flex}>
            <Text style={[styles.name, a.kind === "other" && ownWords]}>{a.kind === "other" ? a.label || t("amenity.other") : t(`amenity.${a.kind}`)}</Text>
            <Text style={styles.body}>{t(a.access ? `access.${a.access}` : "access.unknown")}</Text>
            {a.access_note ? <Text style={[styles.body, ownWords]}>{a.access_note}</Text> : null}
            {a.conditions ? <Text style={[styles.body, ownWords]}>{a.conditions}</Text> : null}
            {a.fee ? <Text style={styles.body}>{`${t("amenities.fee")}: ${formatMoney(a.fee.amount, listing.currency ?? "EUR", locale)} ${t(`fee.${a.fee.period}`)}`}</Text> : null}
          </View>
        </View>
      ))}
    </Section>
  );
}

export function OtherDetailsSection({ listing }: { listing: Listing }) {
  const t = useT();
  const text = listing.other_details?.trim();
  if (!text) return null;
  return (
    <Section title={t("otherDetails.title")}>
      <Text style={[styles.text, ownWords]}>{text}</Text>
    </Section>
  );
}

export function RentToOwnSection({ listing }: { listing: Listing }) {
  const t = useT();
  if (!listing.rent_to_own) return null;
  const summary = rentToOwnSummary(listing.price_monthly, listing.rent_to_own);
  if (summary.problems.length > 0) return null;
  return (
    <Section title={t("rto.title")}>
      <RentToOwnTable summary={summary} currency={listing.currency ?? "EUR"} />
      {listing.rent_to_own.conditions ? (
        <View style={styles.block}>
          <Text style={styles.name}>{t("rto.conditions")}</Text>
          <Text style={[styles.body, ownWords]}>{listing.rent_to_own.conditions}</Text>
        </View>
      ) : null}
      <Notice>{t("rto.review")}</Notice>
    </Section>
  );
}

/** "Up to 4 people", once the owner has confirmed it. */
export function OccupancyLine({ listing }: { listing: Listing }) {
  const t = useT();
  const row = useRow();
  if (!listing.max_occupants) return null;
  return (
    <View style={[styles.occupancy, row]}>
      <Ionicons name="people-outline" size={16} color={colors.textSecondary} />
      <Text style={styles.body}>{listing.max_occupants === 1 ? t("occupancy.displayOne") : t("occupancy.display", { n: listing.max_occupants })}</Text>
    </View>
  );
}

/** The itemised costs and the one total, or null when the owner hasn't declared them all. */
export function declaredMoveIn(listing: Listing) {
  if (!listing.rental_conditions_declared) return null;
  const breakdown = moveInBreakdown({
    currency: listing.currency ?? "EUR",
    rent: listing.price_monthly,
    utilities_monthly: listing.utilities_monthly,
    deposit: listing.deposit,
    advance_rent_months: listing.advance_rent_months,
    advance_includes_first_month: listing.advance_includes_first_month,
    upfront_charges: listing.upfront_charges,
    option_fee: listing.rent_to_own?.option_fee,
  });
  return breakdown.problems.length === 0 ? breakdown : null;
}

/** Move-in costs a rental's owner declared, the monthly amount after that, and the conditions in their words. */
export function MoveInDetails({ listing, breakdown }: { listing: Listing; breakdown: NonNullable<ReturnType<typeof declaredMoveIn>> }) {
  const t = useT();
  const { locale } = useLocale();
  const monthly = (listing.price_monthly ?? 0) + (listing.utilities_monthly ?? 0);
  return (
    <>
      <Text style={[styles.name, styles.block]}>{t("moveIn.title")}</Text>
      <MoveInTable breakdown={breakdown} />
      <Text style={styles.body}>{t("moveIn.monthly", { amount: formatMoney(monthly, breakdown.currency, locale) })}</Text>
      {listing.rental_conditions ? (
        <View style={styles.conditions}>
          <Text style={styles.name}>{t("rental.conditions")}</Text>
          <Text style={[styles.body, ownWords]}>{listing.rental_conditions}</Text>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  title: { ...typography.h2, color: colors.text, marginBottom: spacing.md },
  amenity: { gap: spacing.md, paddingVertical: spacing.sm + 2, alignItems: "flex-start" },
  flex: { flex: 1 },
  name: { ...typography.bodyBold, color: colors.text },
  body: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  text: { ...typography.body, color: colors.text },
  block: { marginBottom: spacing.md },
  conditions: { marginTop: spacing.md },
  occupancy: { alignItems: "center", gap: 6, marginTop: spacing.xs },
});
