// What the listing wizard and the dashboard editor share around lib/listings/draft.ts: reading a
// listing into the editor, the facts the questions are checked against, and what gets saved. Pure.
import type { Amenity, Confirmation } from "./details.ts";
import { detailsColumns, detailsFromRow, evaluate, type DetailsValue, type GapContext } from "./draft.ts";
import type { Listing } from "../../types/index.ts";

/**
 * Adds an amenity the owner only ticked, with nobody's access assumed, so Zouza has something to ask
 * about. One the owner already described, or said doesn't exist, is left alone.
 */
export function seedAmenities(details: DetailsValue, ticked: Partial<Record<Exclude<Amenity["kind"], "other">, boolean>>): DetailsValue {
  const absent = new Set(details.responses.filter((r) => r.key.startsWith("amenity_absent:")).map((r) => r.key.slice(15)));
  const amenities = [...details.amenities];
  for (const [kind, on] of Object.entries(ticked) as [Exclude<Amenity["kind"], "other">, boolean | undefined][]) {
    if (on && !absent.has(kind) && !amenities.some((a) => a.kind === kind)) amenities.push({ kind, access: null });
  }
  return amenities.length === details.amenities.length ? details : { ...details, amenities };
}

/** The chat's answer changed: an amenity un-ticked again goes, unless the owner has described it. */
export function unseedAmenities(details: DetailsValue, ticked: Partial<Record<Amenity["kind"], boolean>>): DetailsValue {
  const amenities = details.amenities.filter((a) => ticked[a.kind] !== false || a.access);
  return amenities.length === details.amenities.length ? details : { ...details, amenities };
}

/** The owner says an amenity isn't there: gone, and not asked about again. */
export function dismissAmenity(details: DetailsValue, amenity: Amenity): DetailsValue {
  const amenities = details.amenities.filter((a) => a !== amenity && (amenity.kind === "other" || a.kind !== amenity.kind || a.access));
  if (amenity.access || amenity.kind === "other") return { ...details, amenities };
  const key = `amenity_absent:${amenity.kind}`;
  return {
    ...details,
    amenities,
    responses: [
      ...details.responses.filter((r) => r.key !== key),
      { key, message: "confirm.generic", status: "confirmed", answer: "-", created_at: new Date().toISOString() },
    ],
  };
}

/** Records the owner's answer (or confirmation) to one question. */
export const respond = (details: DetailsValue, c: Confirmation): DetailsValue => ({
  ...details,
  responses: [...details.responses.filter((r) => r.key !== c.key), c],
});

/** A saved listing in the editor. Homes from before the details keep their pool and parking, as questions. */
export const detailsFromListing = (listing: Listing): DetailsValue => detailsFromRow(listing as unknown as Record<string, unknown>);

export function contextFor(listing: Listing): GapContext {
  return {
    mode: listing.mode,
    price_monthly: listing.price_monthly ?? null,
    bedrooms: listing.bedrooms,
    bathrooms: listing.bathrooms,
    size_m2: listing.size_m2,
    furnished: listing.furnished,
    pets_allowed: listing.pets_allowed,
    free_text: [listing.owner_rules, listing.description].filter(Boolean).join("\n"),
    // Questions an AI check on the website asked stay until they are answered.
    extra: (listing.confirmations ?? []).filter((c) => c.key.startsWith("ai:") && c.status === "open"),
  };
}

/**
 * The detail columns to save. A move-in total is stored only once the owner has said the charges
 * are complete: until then nobody knows it, and older clients would show it as a fact.
 */
export function columnsFor(details: DetailsValue, ctx: GapContext, locale: string) {
  const columns = detailsColumns(
    {
      ...details,
      upfront_charges: details.upfront_charges.filter((c) => c.label.trim() && c.amount > 0),
      amenities: details.amenities.map(({ label, access_note, conditions, ...a }) => ({
        ...a,
        ...(label?.trim() ? { label: label.trim() } : {}),
        ...(access_note?.trim() ? { access_note: access_note.trim() } : {}),
        ...(conditions?.trim() ? { conditions: conditions.trim() } : {}),
      })),
    },
    ctx,
    locale,
  );
  return { ...columns, total_move_in_cost: columns.rental_conditions_declared ? columns.total_move_in_cost : null };
}

/** What stops this listing from going live, as message keys. */
export const blockersFor = (details: DetailsValue, ctx: GapContext) => evaluate(details, ctx).blockers;
