// The one place app field names meet database column names. The app keeps lat/lng,
// rental_duration and image uri/position; the shared schema calls them latitude/longitude, term
// and url/sort_order. Typed against the generated schema so a renamed column fails the typecheck.
import type { Database } from "../../types/database.ts";
import type { Listing, ListingImage } from "../../types/index.ts";

type Tables = Database["public"]["Tables"];
type Row = Tables["listings"]["Row"];
type ImageRow = Tables["listing_images"]["Row"];

/** Columns the database withholds from signed-in users (migration 0003); sending one fails the insert. */
type ServerOnly =
  | "verified_owner"
  | "verified_property"
  | "last_verified_at"
  | "rating"
  | "review_count"
  | "owner_name"
  | "slug"
  | "created_at"
  | "updated_at";

export type ListingInsert = Omit<Tables["listings"]["Insert"], ServerOnly>;
export type ListingRow = Row & { listing_images: Pick<ImageRow, "id" | "url" | "sort_order">[] | null };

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
  };
}

/** Only uploaded photos: a local file path would be a broken image for everyone else. */
export function toImageInserts(listingId: string, images: ListingImage[]) {
  return images
    .filter((img) => /^https?:\/\//.test(img.uri))
    .slice(0, MAX_PHOTOS)
    .map((img, i) => ({ listing_id: listingId, url: img.uri, sort_order: i }));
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
    images: [...(row.listing_images ?? [])]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((img) => ({ id: img.id, listing_id: row.id, uri: img.url, position: img.sort_order })),
    faq: (row.faq as unknown as Listing["faq"] | null) ?? [],
    lat: row.latitude ?? undefined,
    lng: row.longitude ?? undefined,
    location_approximate: row.location_approximate ?? undefined,
    rental_duration: row.term ? DURATION[row.term] : undefined,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
