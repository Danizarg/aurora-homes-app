import assert from "node:assert/strict";
import { test } from "node:test";
import { answerQuestion, newInterview, nextQuestion, type Interview } from "./interview.ts";
import { emptyDetails, type DetailsValue, type GapContext } from "./draft.ts";
import { blockersFor, seedAmenities } from "./edit.ts";

const rental: GapContext = { mode: "rent", price_monthly: 1000, bedrooms: 2, free_text: "" };

/** Runs a conversation; returns the questions asked and the state at the end. */
function talk(details: DetailsValue, ctx: GapContext, answers: string[]) {
  let interview: Interview = newInterview();
  const asked: string[] = [];
  for (const heard of answers) {
    const q = nextQuestion(interview, details, ctx);
    assert.ok(q, `nothing left to ask before "${heard}"`);
    asked.push(q.id);
    const r = answerQuestion(interview, q, heard, details, ctx);
    ({ interview, details } = r);
    if (r.facts) ctx = { ...ctx, ...r.facts };
  }
  return { asked, details, ctx, interview, next: nextQuestion(interview, details, ctx) };
}

test("asks_access_occupancy_and_every_rental_condition_until_publishable", () => {
  const start = seedAmenities(emptyDetails(), { pool: true });
  assert.deepEqual(blockersFor(start, rental), ["confirm_max_occupants", "confirm_rental_conditions", "confirm_amenity_access"]);
  const { asked, details, next } = talk(start, rental, [
    "shared with the residents", "four", "yes", "two months", "two months", "yes", "agency fee 300 euros", "no", "yes",
  ]);
  assert.deepEqual(asked, [
    "amenity_access:pool::0", "max_occupants", "check:max_occupants", "deposit", "advance", "advance_first", "charges:0", "charges:1", "declare:4300",
  ]);
  assert.equal(details.amenities[0].access, "shared");
  assert.equal(details.max_occupants, 4);
  assert.equal(details.deposit, 2000);
  assert.equal(details.advance_includes_first_month, true);
  assert.equal(details.rental_conditions_declared, true);
  assert.equal(next, null);
  assert.deepEqual(blockersFor(details, rental), []);
});

test("an_unclear_answer_changes_nothing", () => {
  const start = seedAmenities(emptyDetails(), { pool: true });
  const { asked, details } = talk(start, rental, ["yes", "it has one"]);
  assert.deepEqual(asked, ["amenity_access:pool::0", "amenity_access:pool::0"]);
  assert.equal(details.amenities[0].access, null);
});

test("not_knowing_leaves_the_question_open_and_publishing_blocked", () => {
  const start = seedAmenities(emptyDetails(), { pool: true });
  const { details, next } = talk(start, rental, ["I don't know"]);
  assert.equal(details.amenities[0].access, null);
  assert.equal(next?.id, "max_occupants");
  assert.ok(blockersFor(details, rental).includes("confirm_amenity_access"));
});

test("occupancy_is_only_saved_after_the_owner_agrees", () => {
  const wrong = talk(emptyDetails(), rental, ["fifty", "no"]);
  assert.equal(wrong.details.max_occupants, null);
  assert.equal(wrong.next?.id, "max_occupants");
  assert.equal(talk(emptyDetails(), rental, ["fifteen", "yes"]).details.max_occupants, 15);
});

test("another_arrangement_is_kept_in_the_owners_words_after_checking", () => {
  const start = seedAmenities(emptyDetails(), { garden: true });
  const { details } = talk(start, rental, ["the ground floor flat lets us in on Sundays", "yes"]);
  assert.equal(details.amenities[0].access, "other");
  assert.equal(details.amenities[0].access_note, "the ground floor flat lets us in on Sundays");
});

test("an_amenity_that_does_not_exist_is_dropped_and_not_asked_again", () => {
  const ctx = { ...rental, mode: "buy", price_monthly: null, free_text: "Close to the pool." };
  const { details, next } = talk(emptyDetails(), ctx, ["there is no pool", "yes"]);
  assert.deepEqual(details.amenities, []);
  assert.equal(next, null);
});

test("a_bare_small_number_is_not_a_deposit", () => {
  const start = { ...emptyDetails(), max_occupants: 2 };
  assert.equal(talk(start, rental, ["two"]).details.deposit, null);
  assert.equal(talk(start, rental, ["no deposit"]).details.deposit, 0);
  assert.equal(talk(start, rental, ["1200 euros, about a month"]).details.deposit, 1200);
});

test("saying_the_total_is_wrong_keeps_the_conditions_undeclared", () => {
  const start = { ...emptyDetails(), max_occupants: 2, deposit: 1000, advance_rent_months: 0 };
  const { details, next } = talk(start, rental, ["no", "no"]);
  assert.equal(details.rental_conditions_declared, false);
  assert.equal(next, null);
});

test("rent_to_own_terms_are_asked", () => {
  const start = { ...emptyDetails(true), max_occupants: 2, rental_conditions_declared: true };
  const { asked, details, next } = talk(start, rental, ["three years", "200,000 euros", "50 percent", "5000 euros", "yes"]);
  assert.deepEqual(asked, ["rto_term", "rto_price", "rto_credit", "rto_fee", "rto_fee_credited"]);
  assert.deepEqual(details.rent_to_own, { term_months: 36, purchase_price: 200000, credit: { type: "partial", percent: 50 }, option_fee: 5000, option_fee_credited: true });
  assert.equal(next, null);
});

test("a_contradiction_is_settled_by_a_checked_answer_and_corrects_the_fact", () => {
  const ctx = { ...rental, mode: "buy", price_monthly: null, free_text: "A home with 3 bedrooms." };
  const { asked, details, ctx: after, next } = talk(emptyDetails(), ctx, ["it depends", "three", "yes"]);
  assert.equal(asked[0], "ask:contradiction:bedrooms");
  assert.equal(after.bedrooms, 3);
  assert.equal(details.responses[0].status, "confirmed");
  assert.equal(next, null);
});
