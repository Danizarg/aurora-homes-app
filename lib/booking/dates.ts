import type { BookingKind, BookingRequest, Listing } from "../../types";
import { t as currentT, type Translate } from "../i18n/native";
import { currentFormat, type Format } from "../i18n/useFormat";

/** YYYY-MM-DD in local time. */
export function toIsoDate(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function fromIsoDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function startOfToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function formatDay(iso: string, format: Format, withYear = false) {
  return format.date(fromIsoDate(iso), { day: "numeric", month: "short", year: withYear ? "numeric" : undefined });
}

export function nightsBetween(startIso: string, endIso: string) {
  return Math.round((fromIsoDate(endIso).getTime() - fromIsoDate(startIso).getTime()) / 86_400_000);
}

/** What the listing's calendar asks for: a stay range, a move-in date, or a viewing slot. */
export function bookingKindFor(listing: Pick<Listing, "mode">): BookingKind {
  if (listing.mode === "stay") return "stay";
  if (listing.mode === "buy") return "viewing";
  return "move_in";
}

const copy = (kind: BookingKind) => ({
  get title() {
    return currentT(`booking.${kind}.title`);
  },
  get cta() {
    return currentT(`booking.${kind}.cta`);
  },
  get hint() {
    return currentT(`booking.${kind}.hint`);
  },
});
/** Read while rendering: each text is in the language chosen at that moment. */
export const bookingCopy = { stay: copy("stay"), move_in: copy("move_in"), viewing: copy("viewing") };

/** Every ISO day covered by a non-declined booking, so the calendar can block it. */
export function blockedDaysFrom(bookings: BookingRequest[], listingId: string): Set<string> {
  const days = new Set<string>();
  for (const b of bookings) {
    if (b.listing_id !== listingId || b.status === "declined" || b.status === "cancelled") continue;
    if (b.kind !== "stay") {
      days.add(b.start_date);
      continue;
    }
    const end = b.end_date ?? b.start_date;
    for (let d = fromIsoDate(b.start_date); toIsoDate(d) < end; d = addDays(d, 1)) days.add(toIsoDate(d));
  }
  return days;
}

/** The first date a listing accepts, honouring `available_from`. */
export function earliestDate(listing: Pick<Listing, "available_from">) {
  const today = startOfToday();
  if (!listing.available_from) return today;
  const from = fromIsoDate(listing.available_from);
  return Number.isNaN(from.getTime()) || from < today ? today : from;
}

export function describeBooking(b: BookingRequest, t: Translate = currentT, format: Format = currentFormat()) {
  if (b.kind === "stay" && b.end_date) return `${formatDay(b.start_date, format)} – ${formatDay(b.end_date, format, true)}`;
  return t(b.kind === "move_in" ? "bookings.moveIn" : "bookings.viewing", { date: formatDay(b.start_date, format, true) });
}
