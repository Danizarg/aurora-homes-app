import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_ROOMS, asksRentKind, listingTypeOf, parseCount, positioningForPriceMode, positioningForType, priceModeOf, spokenListingType } from "./wizardAnswers.ts";

test("count_accepts_plain_numbers", () => {
  assert.equal(parseCount("7"), 7);
  assert.equal(parseCount(" 12 "), 12);
  assert.equal(parseCount("0"), 0);
});

test("count_upper_limit_matches_server", () => {
  assert.equal(MAX_ROOMS, 50);
  assert.equal(parseCount("50"), 50);
  assert.equal(parseCount("51"), null);
});

test("count_rejects_non_whole_numbers", () => {
  assert.equal(parseCount(""), null);
  assert.equal(parseCount("2.5"), null);
  assert.equal(parseCount("-1"), null);
  assert.equal(parseCount("abc"), null);
});

test("price_mode_from_positioning", () => {
  assert.equal(priceModeOf("sale"), "sale");
  assert.equal(priceModeOf("rent_holiday"), "rent");
  assert.equal(priceModeOf(undefined), "rent");
});

test("switching_to_sale_sets_sale", () => assert.equal(positioningForPriceMode("sale", "rent_holiday"), "sale"));
test("switching_to_rent_keeps_holiday", () => assert.equal(positioningForPriceMode("rent", "rent_holiday"), "rent_holiday"));
test("switching_to_rent_from_sale_is_long_term", () => assert.equal(positioningForPriceMode("rent", "sale"), "rent_long"));

test("rent_kind_asked_only_for_rentals_without_preset", () => {
  assert.equal(asksRentKind("rent", undefined), true);
  assert.equal(asksRentKind("sale", undefined), false);
  assert.equal(asksRentKind("rent", "rent_holiday"), false);
});

test("rent_to_own_is_a_long_let", () => {
  assert.equal(positioningForType("rent_to_own", "rent_holiday"), "rent_long");
  assert.equal(positioningForType("rent", "rent_holiday"), "rent_holiday");
  assert.equal(listingTypeOf("rent_long", true), "rent_to_own");
  assert.equal(listingTypeOf("rent_long", false), "rent");
  assert.equal(listingTypeOf("sale", true), "sale");
});

test("spoken_listing_type", () => {
  assert.equal(spokenListingType("rent to own, 1200 a month"), "rent_to_own");
  assert.equal(spokenListingType("Alquiler con opción de compra"), "rent_to_own");
  assert.equal(spokenListingType("I want to sell it"), "sale");
  assert.equal(spokenListingType("for rent"), "rent");
  assert.equal(spokenListingType("twelve hundred"), null);
});
