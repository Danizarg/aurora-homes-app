import { test } from "node:test";
import assert from "node:assert/strict";
import { isOnlyName, withoutName } from "./names.ts";
import { parseUtterance } from "./parse.ts";

test("her new name and her old ones are taken off when she is addressed", () => {
  for (const name of ["Zouza", "zouza", "Suza", "Suzi", "Susi", "Suzy", "Susie"]) {
    assert.equal(withoutName(`Hey ${name}, show me villas in Marbella`), "show me villas in Marbella");
    assert.equal(withoutName(`${name} two bedrooms`), "two bedrooms");
    assert.equal(withoutName(`Show me the list, ${name}.`), "Show me the list");
  }
});

test("a name that isn't hers, or a place, stays", () => {
  assert.equal(withoutName("Suzhou"), "Suzhou");
  assert.equal(withoutName("I want to live in Susi"), "I want to live in Susi");
  assert.equal(withoutName("Marbella"), "Marbella");
  assert.equal(withoutName("Suzanne's street"), "Suzanne's street");
});

test("only her name is not a request, and not a place", () => {
  assert.equal(isOnlyName("Hey Zouza!"), true);
  assert.equal(isOnlyName("Suza"), true);
  assert.equal(isOnlyName("Zouza, Madrid"), false);
  assert.equal(parseUtterance("Suza").locationQuery, undefined);
  assert.equal(parseUtterance("Hey Zouza").locationQuery, undefined);
  assert.equal(parseUtterance("Hey Zouza, Marbella").locationQuery, "Marbella");
  assert.equal(parseUtterance("Suzi, I want to rent in Madrid").locationQuery, "Madrid");
});
