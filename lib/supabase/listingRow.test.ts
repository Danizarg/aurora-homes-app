import { test } from "node:test";
import assert from "node:assert/strict";
import { fromListingRow, toImageInserts, toListingInsert, type ListingRow } from "./listingRow.ts";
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
  for (const col of ["verified_owner", "verified_property", "last_verified_at", "rating", "review_count", "owner_name", "slug", "created_at", "updated_at"]) {
    assert.equal(col in row, false, col);
  }
});

test("only_uploaded_photos_are_saved", () => {
  const images = [
    { id: "a", listing_id: "x", uri: "file:///phone.jpg", position: 0 },
    { id: "b", listing_id: "x", uri: "https://cdn/1.jpg", position: 1 },
  ];
  assert.deepEqual(toImageInserts("L1", images), [{ listing_id: "L1", url: "https://cdn/1.jpg", sort_order: 0 }]);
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
