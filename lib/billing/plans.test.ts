import assert from "node:assert/strict";
import { test } from "node:test";
import { MOST_PHOTOS, PLANS, canStage, offersFor, photoLimitFor, planForProduct, planIdFrom } from "./plans.ts";

test("photo_limits_follow_the_plan", () => {
  assert.equal(photoLimitFor("free"), 20);
  assert.equal(photoLimitFor("plus"), 20);
  assert.equal(photoLimitFor("pro"), 20);
  assert.equal(photoLimitFor("agency"), 40);
  assert.equal(photoLimitFor("enterprise"), 40);
  assert.equal(Math.max(...PLANS.map((p) => p.photos)), MOST_PHOTOS);
});

test("unknown_plan_values_mean_free", () => {
  assert.equal(planIdFrom("pro"), "pro");
  assert.equal(planIdFrom("platinum"), "free");
  assert.equal(planIdFrom(null), "free");
  assert.equal(planIdFrom(undefined), "free");
});

test("every_paid_plan_has_its_own_product", () => {
  const ids = PLANS.filter((p) => p.productId).map((p) => p.productId);
  assert.deepEqual(ids, ["ai.zouza.app.plus.monthly", "ai.zouza.app.pro.monthly", "ai.zouza.app.agency.monthly"]);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(planForProduct("ai.zouza.app.pro.monthly")?.id, "pro");
  assert.equal(planForProduct("something.else"), undefined);
  assert.equal(planForProduct(null), undefined);
});

test("free_accounts_can_subscribe_to_every_paid_plan", () => {
  const offers = offersFor("free", []);
  assert.deepEqual(offers.map((o) => [o.plan.id, o.action]), [["plus", "subscribe"], ["pro", "subscribe"], ["agency", "subscribe"]]);
});

test("paying_through_apple_can_switch_and_sees_the_current_plan", () => {
  const offers = offersFor("pro", ["ai.zouza.app.pro.monthly"]);
  assert.deepEqual(offers.map((o) => [o.plan.id, o.action]), [["plus", "switch"], ["pro", "current"], ["agency", "switch"]]);
});

test("paying_another_way_is_offered_nothing_so_nobody_pays_twice", () => {
  assert.deepEqual(offersFor("plus", []), []);
  assert.deepEqual(offersFor("agency", ["not.ours"]), []);
});

test("ai_staging_starts_at_pro", () => {
  assert.deepEqual((["free", "plus", "pro", "agency", "enterprise"] as const).map(canStage), [false, false, true, true, true]);
});
