// Small rules behind the listing wizard's room and price answers. Pure module (Node-testable).

export type Positioning = "rent_long" | "rent_holiday" | "sale";
export type PriceMode = "rent" | "sale";

/** Highest bedroom or bathroom count the app accepts; the same limit /api/suzi/generate enforces. */
export const MAX_ROOMS = 50;

/** A whole number from 0 to MAX_ROOMS typed on the keypad, or null. */
export function parseCount(text: string): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n <= MAX_ROOMS ? n : null;
}

export function priceModeOf(positioning: Positioning | undefined): PriceMode {
  return positioning === "sale" ? "sale" : "rent";
}

/** The positioning after the Rent / Sale switch on the price step; a holiday let stays one. */
export function positioningForPriceMode(mode: PriceMode, current: Positioning | undefined): Positioning {
  if (mode === "sale") return "sale";
  return current === "rent_holiday" ? "rent_holiday" : "rent_long";
}

/** The chat asks "long-term or holiday stay?" only for a rental whose kind wasn't decided before the wizard. */
export function asksRentKind(mode: PriceMode, preset: Positioning | undefined): boolean {
  return mode === "rent" && !preset;
}

/** What the owner offers. Rent-to-own is stored as a rental with terms, not as a mode of its own. */
export type ListingType = "rent" | "sale" | "rent_to_own";
export const LISTING_TYPES: ListingType[] = ["rent", "sale", "rent_to_own"];

export function listingTypeOf(positioning: Positioning | undefined, rentToOwn: boolean): ListingType {
  if (positioning === "sale") return "sale";
  return rentToOwn ? "rent_to_own" : "rent";
}

/** Rent-to-own is always a long let: nobody buys a home through a holiday stay. */
export function positioningForType(type: ListingType, current: Positioning | undefined): Positioning {
  return type === "rent_to_own" ? "rent_long" : positioningForPriceMode(type, current);
}

/** The listing type someone says out loud, or null. Rent-to-own first: it contains "rent" and often "buy". */
export function spokenListingType(text: string): ListingType | null {
  if (/\brent[\s-]*to[\s-]*(own|buy)\b|\b(option to (buy|purchase)|lease[\s-]option)\b|\bmietkauf\b|opci[oó]n (de|a) compra/i.test(text)) return "rent_to_own";
  if (/\b(sale|sell|selling|verkaufen|verkauf|vender|venta)\b/i.test(text)) return "sale";
  if (/\b(rent|rental|monthly|a month|per month|vermieten|miete|alquilar|alquiler)\b/i.test(text)) return "rent";
  return null;
}
