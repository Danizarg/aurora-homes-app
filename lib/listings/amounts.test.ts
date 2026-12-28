import assert from "node:assert/strict";
import { test } from "node:test";
import { latinDigits, parseAmount } from "./amounts.ts";

test("an amount is read whichever way it is written", () => {
  const typed: [string, number | null][] = [
    ["1200", 1200], ["1.200", 1200], ["1,200", 1200], ["1 200,50", 1200.5], ["€1,200.5", 1200.5], ["99.5", 99.5], ["99,5", 99.5], ["1.234.567", 1234567],
    ["0.125", 0.125], ["٩٠٠", 900], ["۱۲۰۰", 1200], ["१२००", 1200], ["１２００", 1200], ["", null], ["none", null],
  ];
  for (const [text, amount] of typed) assert.equal(parseAmount(text), amount, text);
  assert.equal(latinDigits("٣ rooms"), "3 rooms");
});
