import assert from "node:assert/strict";
import { test } from "node:test";
import {
  heardAbsent, heardAccess, heardCharge, heardDraft, heardFeatures, heardFee, heardNext, heardNumber, heardOnlyNext, heardPublish, heardRentKind, heardSkip, heardYesNo,
} from "./spokenDetails.ts";

test("numbers_in_three_languages_and_both_decimal_styles", () => {
  assert.equal(heardNumber("four people"), 4);
  assert.equal(heardNumber("vier Personen"), 4);
  assert.equal(heardNumber("una fianza de dos meses"), 2);
  assert.equal(heardNumber("eine"), 1);
  assert.equal(heardNumber("1.200 Euro"), 1200);
  assert.equal(heardNumber("1,200 euros"), 1200);
  assert.equal(heardNumber("1.200,50 €"), 1200.5);
  assert.equal(heardNumber("zwei oder drei"), null);
  assert.equal(heardNumber("I have to check"), null);
});

test("yes_and_no", () => {
  for (const y of ["Yes.", "ja, genau", "Sí", "that's right"]) assert.equal(heardYesNo(y), true, y);
  for (const n of ["No.", "nein", "none", "that's not right", "das stimmt nicht, nein"]) assert.notEqual(heardYesNo(n), true, n);
  assert.equal(heardYesNo("not correct"), false);
  assert.equal(heardYesNo("the blue one"), null);
});

test("access_only_when_one_group_is_named", () => {
  assert.equal(heardAccess("It's private"), "private");
  assert.equal(heardAccess("only our apartment"), "private");
  assert.equal(heardAccess("shared with the neighbours"), "shared");
  assert.equal(heardAccess("not private, it's communal"), "shared");
  assert.equal(heardAccess("everyone in the building"), "shared");
  assert.equal(heardAccess("die Bewohner der Anlage"), "shared");
  assert.equal(heardAccess("compartida con los vecinos"), "shared");
  assert.equal(heardAccess("open to the public"), "public");
  assert.equal(heardAccess("öffentlich"), "public");
  assert.equal(heardAccess("private or shared"), null);
  assert.equal(heardAccess("everyone can use it"), null);
  assert.equal(heardAccess("yes, there's a pool"), null);
});

test("skips_and_missing_amenities", () => {
  for (const s of ["I don't know", "skip that", "weiß ich nicht", "no lo sé"]) assert.equal(heardSkip(s), true, s);
  assert.equal(heardSkip("no"), false);
  assert.equal(heardAbsent("there is no pool"), true);
  assert.equal(heardAbsent("es gibt keinen Pool"), true);
  assert.equal(heardAbsent("the pool is shared"), false);
});

test("a_fee_needs_amount_and_period", () => {
  assert.deepEqual(heardFee("residents, 30 euros a month"), { amount: 30, period: "month" });
  assert.deepEqual(heardFee("5 Euro pro Nutzung"), { amount: 5, period: "use" });
  assert.equal(heardFee("residents, 30 euros"), null);
  assert.equal(heardFee("shared, billed monthly"), null);
});

test("a_charge_needs_a_name_and_one_amount", () => {
  assert.deepEqual(heardCharge("Yes, an agency fee of 300 euros"), { label: "Agency fee", amount: 300 });
  assert.deepEqual(heardCharge("Reinigung 150 Euro"), { label: "Reinigung", amount: 150 });
  assert.equal(heardCharge("300 euros"), null);
  assert.equal(heardCharge("cleaning"), null);
  assert.equal(heardCharge("cleaning 100 and admin 50"), null);
});

test("big_prices_in_words", () => {
  assert.equal(heardNumber("1,5 Millionen Euro"), 1500000);
  assert.equal(heardNumber("250 mil euros"), 250000);
  assert.equal(heardNumber("250 thousand"), 250000);
});

test("a_denied_feature_is_not_a_feature", () => {
  assert.deepEqual(heardFeatures("a pool and sea view"), ["pool", "seaView"]);
  assert.deepEqual(heardFeatures("no pool, but a garden"), ["garden"]);
  assert.deepEqual(heardFeatures("kein Pool, aber eine Terrasse"), ["terrace"]);
  assert.deepEqual(heardFeatures("sin piscina"), []);
  assert.deepEqual(heardFeatures("unfurnished, with parking"), ["garage"]);
  assert.deepEqual(heardFeatures("none"), []);
  assert.equal(heardFeatures("let me think"), null);
});

test("moving_on_and_publishing", () => {
  for (const s of ["next", "weiter bitte", "siguiente", "ok"]) assert.equal(heardNext(s), true, s);
  assert.equal(heardNext("wait"), false);
  assert.equal(heardOnlyNext("Weiter."), true);
  assert.equal(heardOnlyNext("yes"), false);
  for (const s of ["publish it", "ja, veröffentlichen", "sí, publícalo", "adelante"]) assert.equal(heardPublish(s), true, s);
  for (const s of ["no", "don't publish", "nicht veröffentlichen", "no lo publiques"]) assert.equal(heardPublish(s), false, s);
  assert.equal(heardDraft("als Entwurf speichern"), true);
  assert.equal(heardRentKind("a long-term rental"), "rent_long");
  assert.equal(heardRentKind("Ferienunterkunft"), "rent_holiday");
  assert.equal(heardRentKind("either"), null);
});
