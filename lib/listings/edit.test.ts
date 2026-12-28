import assert from "node:assert/strict";
import { test } from "node:test";
import { amountText, parseAmount } from "./amounts.ts";
import { emptyDetails, evaluate, type GapContext } from "./draft.ts";
import { blockersFor, columnsFor, contextFor, detailsFromListing, dismissAmenity, seedAmenities, unseedAmenities } from "./edit.ts";
import { clampPlacement, pageAfterSwipe, zoomAround } from "./zoom.ts";
import type { Listing } from "../../types/index.ts";

const rental: GapContext = { mode: "rent", price_monthly: 1000 };
const old = { id: "x", mode: "rent", pool: true, garage: true, price_monthly: 900, deposit: 900, description: "", bedrooms: 2 } as unknown as Listing;

test("an_older_home_keeps_pool_and_parking_when_edited", () => {
  const details = detailsFromListing(old);
  assert.deepEqual(details.amenities, [{ kind: "pool", access: null }, { kind: "parking", access: null }]);
  const columns = columnsFor(details, contextFor(old), "en");
  assert.equal(columns.pool, true);
  assert.equal(columns.garage, true);
});

test("ticking_and_unticking_never_touches_what_the_owner_described", () => {
  const ticked = seedAmenities(emptyDetails(), { pool: true, garden: true, terrace: false });
  assert.deepEqual(ticked.amenities, [{ kind: "pool", access: null }, { kind: "garden", access: null }]);
  const described = { ...ticked, amenities: [{ kind: "pool" as const, access: "private" as const }, ticked.amenities[1]] };
  assert.deepEqual(unseedAmenities(described, { pool: false, garden: false }).amenities, [{ kind: "pool", access: "private" }]);
});

test("a_dismissed_amenity_is_not_brought_back_by_the_text", () => {
  const ctx = { ...rental, mode: "buy", price_monthly: null, free_text: "Next to the public pool." };
  const { amenities } = evaluate(emptyDetails(), ctx);
  assert.equal(amenities.length, 1);
  const without = dismissAmenity({ ...emptyDetails(), amenities }, amenities[0]);
  assert.deepEqual(evaluate(without, ctx).amenities, []);
  assert.deepEqual(blockersFor(without, ctx), []);
});

test("no_move_in_total_until_the_owner_declares_the_charges", () => {
  const details = { ...emptyDetails(), deposit: 1000, advance_rent_months: 1, upfront_charges: [{ label: "Agency", amount: 200 }, { label: "", amount: 50 }] };
  assert.equal(columnsFor(details, rental, "en").total_move_in_cost, null);
  const declared = columnsFor({ ...details, rental_conditions_declared: true }, rental, "en");
  assert.equal(declared.total_move_in_cost, 2200); // the month in advance is the first month
  assert.deepEqual(declared.upfront_charges, [{ label: "Agency", amount: 200 }]);
});

test("amounts_in_either_notation", () => {
  assert.deepEqual(["1.200", "1,200", "1 200,50", "€1200.5", "99,5", "0.125", "", "abc"].map(parseAmount), [1200, 1200, 1200.5, 1200.5, 99.5, 0.125, null, null]);
  assert.equal(amountText(null), "");
  assert.equal(amountText(0), "0");
});

test("zoom_keeps_the_point_under_the_fingers_and_the_photo_on_screen", () => {
  const stage = { width: 400, height: 800 };
  assert.deepEqual(zoomAround({ scale: 1, x: 0, y: 0 }, 2, { x: 300, y: 400 }, stage), { scale: 2, x: -100, y: 0 });
  assert.equal(zoomAround({ scale: 1, x: 0, y: 0 }, 99, { x: 200, y: 400 }, stage).scale, 4);
  assert.deepEqual(clampPlacement({ scale: 1, x: 50, y: 50 }, stage), { scale: 1, x: 0, y: 0 });
  assert.equal(clampPlacement({ scale: 2, x: 999, y: 0 }, stage).x, 200);
});

test("a_swipe_moves_one_photo_and_stops_at_the_ends", () => {
  assert.equal(pageAfterSwipe(1, -120, 0, 400, 3), 2);
  assert.equal(pageAfterSwipe(1, -20, -900, 400, 3), 2);
  assert.equal(pageAfterSwipe(1, 30, 0, 400, 3), 1);
  assert.equal(pageAfterSwipe(0, 200, 0, 400, 3), 0);
  assert.equal(pageAfterSwipe(2, -200, 0, 400, 3), 2);
});
