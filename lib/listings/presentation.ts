import type { Listing } from "../../types";
import { intlLocale, t } from "../i18n/native";
import { formatMoney as formatCurrency } from "./details.ts";

// Everything here is in the language selected right now. A component that shows it calls useT() or
// useLocale() as well, so it redraws when the language changes.

// A home shows only what people actually said about it; with no reviews it is "New".
export function ratingFor(listing: Listing): number | null {
  return listing.review_count ? (listing.rating ?? null) : null;
}

export function reviewCountFor(listing: Listing) {
  return listing.review_count ?? 0;
}

export function isGuestFavourite(listing: Listing) {
  return listing.verified_property && reviewCountFor(listing) >= 3 && (ratingFor(listing) ?? 0) >= 4.85;
}

export function formatRating(listing: Listing) {
  return ratingFor(listing)?.toFixed(2) ?? t("listing.new");
}

/** Read when shown, never copied into a constant: the names follow the language. */
export const propertyTypeLabel: Readonly<Record<Listing["property_type"], string>> = {
  get apartment() { return t("propertyType.apartment"); },
  get villa() { return t("propertyType.villa"); },
  get townhouse() { return t("propertyType.townhouse"); },
  get studio() { return t("propertyType.studio"); },
  get loft() { return t("propertyType.loft"); },
  get house() { return t("propertyType.house"); },
};

/** "Apartment in Marbella" — Airbnb's card headline. */
export function headlineFor(listing: Listing) {
  return t("listing.headline", { type: propertyTypeLabel[listing.property_type], city: listing.city });
}

export function isSale(listing: Listing) {
  return listing.mode === "buy";
}

export function priceNumber(listing: Listing) {
  return isSale(listing) ? listing.price_sale ?? 0 : listing.price_monthly ?? 0;
}

export function formatMoney(value: number, currency = "EUR") {
  return formatCurrency(value, currency, intlLocale());
}

/** { amount: "€1,200", unit: "/ month" }: the amount bold, the unit regular. */
export function priceParts(listing: Listing) {
  return {
    amount: formatMoney(priceNumber(listing), listing.currency),
    unit: isSale(listing) ? "" : t("wiz.price.perMonth"),
  };
}

export function priceLine(listing: Listing) {
  const { amount, unit } = priceParts(listing);
  return unit ? `${amount} ${unit}` : amount;
}

/** "2 bedrooms · 2 bathrooms · 88 m²" */
export function specsLine(listing: Listing) {
  return [bedroomsText(listing.bedrooms), bathroomsText(listing.bathrooms), t("listing.size", { n: listing.size_m2.toLocaleString(intlLocale()) })].join(" · ");
}

export const bedroomsText = (n: number) => (n === 1 ? t("listing.bedroomsOne") : t("listing.bedrooms", { n }));
export const bathroomsText = (n: number) => (n === 1 ? t("listing.bathroomsOne") : t("listing.bathrooms", { n }));

/** "2026-08-01" → "1 Aug 2026"; anything unparsable is returned as-is. */
export function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(intlLocale(), { day: "numeric", month: "short", year: "numeric" });
}

export function highlightFor(listing: Listing) {
  if (listing.sea_view) return t("feature.seaView");
  if (listing.pool) return t("amenity.pool");
  if (listing.garage) return t("amenity.parking");
  if (listing.furnished) return t("feature.furnished");
  return listing.address_area;
}
