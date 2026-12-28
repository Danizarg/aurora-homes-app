// The one place app field names meet database column names. The app keeps lat/lng,
// rental_duration and image uri/position; the shared schema calls them latitude/longitude, term
// and url/sort_order. Typed against the generated schema so a renamed column fails the typecheck.
//
// Reads never assume migration 0015 (listing details, photo categories) has run: a missing column
// arrives as undefined and becomes "not stated". Writes may be refused for it; the caller then
// retries without those columns (see withoutDetailsColumns and withoutImageDetails).
import type { Database, Json } from "../../types/database.ts";
import type { ImageKind, Listing, ListingImage } from "../../types/index.ts";
import { withoutDetailsColumns } from "../listings/draft.ts";
import { asPhotoCategory, normalizeAmenities, normalizeCharges, normalizeConfirmations, normalizeRentToOwn } from "../listings/details.ts";

type Tables = Database["public"]["Tables"];
type Row = Tables["listings"]["Row"];
type ImageRow = Tables["listing_images"]["Row"];

/** Columns the database withholds from signed-in users (migration 0003); sending one fails the insert. */
type ServerOnly =
  | "verified_owner"
  | "verified_property"
  | "verified_authorization"
  | "last_verified_at"
  | "rating"
  | "review_count"
  | "owner_name"
  | "slug"
  | "created_at"
  | "updated_at";

export type ListingInsert = Omit<Tables["listings"]["Insert"], ServerOnly>;
export type ListingUpdate = Omit<Tables["listings"]["Update"], ServerOnly | "id" | "owner_id">;
export type ImageInsert = Tables["listing_images"]["Insert"];
type StoredImage = Pick<ImageRow, "id" | "url" | "sort_order"> & Partial<ImageRow>;
export type ListingRow = Row & { listing_images: StoredImage[] | null };

/** The most photos any plan allows. The database enforces the real limit for each plan (trigger listing_images_cap); the app offers what the signed-in plan allows. */
export const MAX_PHOTOS = 40;

const TERM = { short: "short_term", seasonal: "medium_term", long: "long_term" } as const;
const DURATION: Record<string, Listing["rental_duration"]> = {
  short_term: "short",
  medium_term: "seasonal",
  long_term: "long",
};

export function toListingInsert(listing: Listing, ownerId: string): ListingInsert {
  return {
    owner_id: ownerId,
    mode: listing.mode,
    intent: listing.intent,
    title: listing.title,
    description: listing.description,
    city: listing.city,
    country: listing.country,
    address_area: listing.address_area,
    property_type: listing.property_type,
    bedrooms: Math.round(listing.bedrooms),
    bathrooms: Math.round(listing.bathrooms),
    size_m2: Math.round(listing.size_m2),
    price_monthly: listing.price_monthly ?? null,
    price_sale: listing.price_sale ?? null,
    utilities_monthly: listing.utilities_monthly ?? null,
    deposit: listing.deposit ?? null,
    total_move_in_cost: listing.total_move_in_cost ?? null,
    pets_allowed: listing.pets_allowed,
    pool: listing.pool,
    sea_view: listing.sea_view,
    garage: listing.garage,
    furnished: listing.furnished,
    faq: listing.faq.map(({ question, answer }) => ({ question, answer })),
    latitude: listing.lat ?? null,
    longitude: listing.lng ?? null,
    location_approximate: listing.location_approximate ?? true,
    term: listing.rental_duration ? TERM[listing.rental_duration] : null,
    status: listing.status,
    other_details: listing.other_details?.trim() || null,
    amenities: (listing.amenities ?? []) as unknown as Json,
    currency: listing.currency ?? "EUR",
    advance_rent_months: listing.advance_rent_months ?? null,
    advance_includes_first_month: listing.advance_includes_first_month ?? true,
    upfront_charges: (listing.upfront_charges ?? []) as unknown as Json,
    rental_conditions: listing.rental_conditions?.trim() || null,
    rental_conditions_declared: listing.rental_conditions_declared ?? false,
    max_occupants: listing.max_occupants ?? null,
    rent_to_own: (listing.rent_to_own ?? null) as unknown as Json,
    confirmations: (listing.confirmations ?? []) as unknown as Json,
    source_language: listing.source_language ?? null,
    lister_type: listing.lister_type ?? "owner",
  };
}

/**
 * The same write for databases that are behind, newest first: everything; without the lister type
 * (before migration 0019); and without the listing details too (before 0015).
 */
export function writesToTry<T extends Record<string, unknown>>(row: T): { row: Partial<T>; detailsDropped: boolean }[] {
  const { lister_type: _, ...known } = row;
  return [
    { row, detailsDropped: false },
    { row: known as Partial<T>, detailsDropped: false },
    { row: withoutDetailsColumns(known) as Partial<T>, detailsDropped: true },
  ];
}

/** Only uploaded photos: a local file path would be a broken image for everyone else. */
export function toImageInserts(listingId: string, images: ListingImage[], firstPosition = 0): ImageInsert[] {
  const uploaded = images.filter((img) => /^https?:\/\//.test(img.uri)).slice(0, MAX_PHOTOS);
  const cover = uploaded.find((img) => img.is_cover);
  return uploaded.map((img, i) => ({
    listing_id: listingId,
    url: img.uri,
    sort_order: firstPosition + i,
    category: asPhotoCategory(img.category),
    category_source: img.category ? (img.category_source ?? "ai") : null,
    is_cover: img === cover,
  }));
}

/** The photo rows for a database from before migration 0015. Without a cover column, the cover goes first. */
export function withoutImageDetails(rows: ImageInsert[]): ImageInsert[] {
  const first = Math.min(...rows.map((r) => r.sort_order ?? 0));
  return [...rows]
    .sort((a, b) => Number(b.is_cover ?? false) - Number(a.is_cover ?? false) || (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map(({ listing_id, url }, i) => ({ listing_id, url, sort_order: first + i }));
}

const labelSource = (source: unknown): "ai" | "owner" | null => (source === "ai" || source === "owner" ? source : null);
const imageKind = (kind: unknown): ImageKind => (kind === "virtually_staged" || kind === "ai_redesigned" ? kind : "photo");

/**
 * In the owner's order, with the cover in front. The first image is the one cards, chats and the
 * map show small and without a label, so it is always a real photo when the home has one.
 */
function readImages(listingId: string, rows: StoredImage[]): ListingImage[] {
  const images = [...rows]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((img) => ({
      id: img.id,
      listing_id: listingId,
      uri: img.url,
      position: img.sort_order,
      category: asPhotoCategory(img.category),
      category_source: labelSource(img.category_source),
      is_cover: img.is_cover === true,
      kind: imageKind(img.kind),
      source_image_id: img.source_image_id ?? null,
    }));
  const lead = images.find((i) => i.is_cover && i.kind === "photo") ?? images.find((i) => i.kind === "photo") ?? images[0];
  return lead ? [lead, ...images.filter((i) => i !== lead)] : images;
}

export function fromListingRow(row: ListingRow): Listing {
  return {
    id: row.id,
    owner_id: row.owner_id,
    mode: row.mode as Listing["mode"],
    intent: row.intent as Listing["intent"],
    title: row.title,
    description: row.description,
    city: row.city,
    country: row.country,
    address_area: row.address_area,
    property_type: row.property_type as Listing["property_type"],
    bedrooms: row.bedrooms,
    bathrooms: row.bathrooms,
    size_m2: row.size_m2,
    price_monthly: row.price_monthly ?? undefined,
    price_sale: row.price_sale ?? undefined,
    utilities_monthly: row.utilities_monthly ?? undefined,
    deposit: row.deposit ?? undefined,
    total_move_in_cost: row.total_move_in_cost ?? undefined,
    pets_allowed: row.pets_allowed,
    pool: row.pool,
    sea_view: row.sea_view,
    garage: row.garage,
    furnished: row.furnished,
    verified_owner: row.verified_owner,
    verified_property: row.verified_property,
    last_verified_at: row.last_verified_at ?? undefined,
    status: row.status as Listing["status"],
    rating: row.rating ?? undefined,
    review_count: row.review_count ?? 0,
    images: readImages(row.id, row.listing_images ?? []),
    faq: (row.faq as unknown as Listing["faq"] | null) ?? [],
    lat: row.latitude ?? undefined,
    lng: row.longitude ?? undefined,
    location_approximate: row.location_approximate ?? undefined,
    rental_duration: row.term ? DURATION[row.term] : undefined,
    created_at: row.created_at,
    updated_at: row.updated_at,
    other_details: row.other_details ?? undefined,
    amenities: normalizeAmenities(row.amenities),
    currency: /^[A-Z]{3}$/.test(row.currency ?? "") ? row.currency : "EUR",
    advance_rent_months: row.advance_rent_months ?? undefined,
    advance_includes_first_month: row.advance_includes_first_month !== false,
    upfront_charges: normalizeCharges(row.upfront_charges),
    rental_conditions: row.rental_conditions ?? undefined,
    rental_conditions_declared: row.rental_conditions_declared === true,
    max_occupants: row.max_occupants ?? undefined,
    rent_to_own: normalizeRentToOwn(row.rent_to_own),
    confirmations: normalizeConfirmations(row.confirmations),
    source_language: row.source_language ?? undefined,
    owner_rules: row.owner_rules ?? undefined,
    floor_plan_url: row.floor_plan_url ?? undefined,
    floor_plan_model_status: row.floor_plan_model_status === "approved" || row.floor_plan_model_status === "draft" ? row.floor_plan_model_status : "none",
    lister_type: row.lister_type === "agent" ? "agent" : "owner",
    verified_authorization: row.verified_authorization === true,
  };
}
