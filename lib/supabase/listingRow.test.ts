import { test } from "node:test";
import assert from "node:assert/strict";
import { fromListingRow, toImageInserts, toListingInsert, withoutImageDetails, writesToTry, type ListingRow } from "./listingRow.ts";
import type { Listing } from "../../types/index.ts";

const listing: Listing = {
  id: "tmp",
  owner_id: "u1",
  mode: "stay",
  intent: "rent_out",
  title: "Loft by the port",
  description: "",
  city: "Valencia",
  country: "Spain",
  address_area: "Port",
  property_type: "loft",
  bedrooms: 1,
  bathrooms: 1,
  size_m2: 54.6,
  price_monthly: 1200,
  pets_allowed: false,
  pool: false,
  sea_view: true,
  garage: false,
  furnished: true,
  verified_owner: false,
  verified_property: false,
  lat: 39.46,
  lng: -0.33,
  rental_duration: "seasonal",
  status: "published",
  images: [],
  faq: [{ question: "Pets?", answer: "No." }],
  created_at: "2026-12-11T00:00:00Z",
  updated_at: "2026-12-11T00:00:00Z",
};

test("insert_uses_database_column_names", () => {
  const row = toListingInsert(listing, "u1");
  assert.equal(row.latitude, 39.46);
  assert.equal(row.longitude, -0.33);
  assert.equal(row.term, "medium_term");
  assert.equal(row.size_m2, 55);
  for (const gone of ["lat", "lng", "rental_duration"]) assert.equal(gone in row, false, gone);
});

test("insert_never_sends_server_only_columns", () => {
  const row = toListingInsert(listing, "u1");
  for (const col of ["verified_owner", "verified_property", "verified_authorization", "last_verified_at", "rating", "review_count", "owner_name", "slug", "created_at", "updated_at"]) {
    assert.equal(col in row, false, col);
  }
});

test("only_uploaded_photos_are_saved", () => {
  const images = [
    { id: "a", listing_id: "x", uri: "file:///phone.jpg", position: 0 },
    { id: "b", listing_id: "x", uri: "https://cdn/1.jpg", position: 1 },
  ];
  assert.deepEqual(toImageInserts("L1", images), [
    { listing_id: "L1", url: "https://cdn/1.jpg", sort_order: 0, category: null, category_source: null, is_cover: false },
  ]);
});

test("row_reads_back_with_pin_duration_and_ordered_photos", () => {
  const row = {
    ...toListingInsert(listing, "u1"),
    id: "L1",
    verified_owner: false,
    verified_property: false,
    last_verified_at: null,
    created_at: listing.created_at,
    updated_at: listing.updated_at,
    listing_images: [
      { id: "2", url: "https://cdn/2.jpg", sort_order: 1 },
      { id: "1", url: "https://cdn/1.jpg", sort_order: 0 },
    ],
  } as unknown as ListingRow;
  const back = fromListingRow(row);
  assert.equal(back.lat, 39.46);
  assert.equal(back.rental_duration, "seasonal");
  assert.deepEqual(back.images.map((i) => i.uri), ["https://cdn/1.jpg", "https://cdn/2.jpg"]);
});

/** A row exactly as a database from before migration 0015 returns it. */
const oldRow = {
  id: "L2", owner_id: "u1", mode: "rent", intent: "rent_out", title: "Old home", description: "", city: "Jávea", country: "Spain",
  address_area: "Port", property_type: "apartment", bedrooms: 2, bathrooms: 1, size_m2: 80, price_monthly: 900, deposit: 900, price_sale: null,
  utilities_monthly: null, total_move_in_cost: 1800, pets_allowed: false, pool: true, sea_view: false, garage: true, furnished: false,
  verified_owner: true, verified_property: false, last_verified_at: null, status: "published", rating: null, review_count: 0, faq: [],
  latitude: null, longitude: null, location_approximate: true, term: null, created_at: "", updated_at: "",
  listing_images: [{ id: "b", url: "https://cdn/b.jpg", sort_order: 1 }, { id: "a", url: "https://cdn/a.jpg", sort_order: 0 }],
} as unknown as ListingRow;

test("a_home_from_before_the_details_reads_without_inventing_any", () => {
  const back = fromListingRow(oldRow);
  assert.deepEqual(back.amenities, []);
  assert.equal(back.pool, true);
  assert.equal(back.currency, "EUR");
  assert.equal(back.rental_conditions_declared, false);
  assert.equal(back.max_occupants, undefined);
  assert.equal(back.rent_to_own, null);
  assert.equal(back.lister_type, "owner");
  assert.equal(back.verified_authorization, false);
  assert.deepEqual(back.images.map((i) => [i.id, i.kind]), [["a", "photo"], ["b", "photo"]]);
});

test("details_survive_a_round_trip", () => {
  const details: Partial<Listing> = {
    other_details: "Trastero en el sótano",
    amenities: [{ kind: "pool", access: "shared", label: undefined, access_note: undefined, conditions: "May to September", fee: { amount: 30, period: "month" } }],
    currency: "GBP",
    advance_rent_months: 2,
    advance_includes_first_month: false,
    upfront_charges: [{ label: "Agency", amount: 300 }],
    rental_conditions_declared: true,
    max_occupants: 4,
    lister_type: "agent",
    source_language: "es",
  };
  const back = fromListingRow({ ...oldRow, ...toListingInsert({ ...listing, ...details }, "u1") } as unknown as ListingRow);
  for (const [key, value] of Object.entries(details)) assert.deepEqual(back[key as keyof Listing], value, key);
});

test("the_cover_leads_and_an_ai_version_never_does", () => {
  const image = (id: string, sort_order: number, more = {}) => ({ id, url: `https://cdn/${id}`, sort_order, ...more });
  const read = (images: unknown[]) => fromListingRow({ ...oldRow, listing_images: images } as unknown as ListingRow).images.map((i) => i.id);
  assert.deepEqual(read([image("a", 0), image("b", 1), image("c", 2, { is_cover: true })]), ["c", "a", "b"]);
  assert.deepEqual(read([image("s", 0, { kind: "virtually_staged", is_cover: true, source_image_id: "a" }), image("a", 1)]), ["a", "s"]);
});

test("older_databases_get_the_write_without_what_they_lack", () => {
  const [all, noLister, noDetails] = writesToTry(toListingInsert({ ...listing, max_occupants: 3 }, "u1"));
  assert.equal(all.row.lister_type, "owner");
  assert.equal("lister_type" in noLister.row, false);
  assert.equal(noLister.row.max_occupants, 3);
  assert.equal(noLister.detailsDropped, false);
  assert.equal("max_occupants" in noDetails.row, false);
  assert.equal(noDetails.row.title, listing.title);
  assert.equal(noDetails.detailsDropped, true);
});

test("without_a_cover_column_the_cover_goes_first", () => {
  const rows = toImageInserts("L1", [
    { id: "a", listing_id: "", uri: "https://cdn/a", position: 0, category: "kitchen", category_source: "ai" },
    { id: "b", listing_id: "", uri: "https://cdn/b", position: 1, is_cover: true },
  ], 5);
  assert.deepEqual(rows.map((r) => [r.sort_order, r.category, r.category_source, r.is_cover]), [[5, "kitchen", "ai", false], [6, null, null, true]]);
  assert.deepEqual(withoutImageDetails(rows), [
    { listing_id: "L1", url: "https://cdn/b", sort_order: 5 },
    { listing_id: "L1", url: "https://cdn/a", sort_order: 6 },
  ]);
});
