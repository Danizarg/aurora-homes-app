import { test } from "node:test";
import assert from "node:assert/strict";
import { LOCALES } from "./core.ts";
import { formatDateIn, formatPrice, pluralCategory, translateCount } from "./format.ts";

test("plural forms agree with the standard rules for every language", () => {
  for (const { code } of LOCALES) {
    if (code === "pt") continue; // the bare code is Brazil's, where 0 is singular; ours is Portugal's
    const standard = new Intl.PluralRules(code);
    for (const n of [0, 1, 2, 3, 4, 5, 10, 11, 12, 14, 19, 20, 21, 22, 25, 100, 101, 102, 103, 111, 121]) {
      assert.equal(pluralCategory(code, n), standard.select(n), `${code} ${n}`);
    }
  }
});

test("prices and dates follow the language", () => {
  assert.equal(formatPrice(1200, "en"), "€1,200");
  assert.match(formatPrice(1200, "de"), /^1\.200\s€$/);
  const day = new Date(2027, 2, 9);
  assert.equal(formatDateIn(day, "en", { day: "numeric", month: "short" }), "9 Mar");
  assert.match(formatDateIn(day, "de", { day: "numeric", month: "long" }), /^9\. März$/);
  // The month grid is Gregorian, so its title has to be too.
  assert.match(formatDateIn(day, "fa", { month: "long" }), /مارس/);
});

test("counts pick the form each language uses", () => {
  assert.equal(translateCount("en", "count.homes", 1), "1 home");
  assert.equal(translateCount("en", "count.homes", 1200), "1,200 homes");
  assert.equal(translateCount("de", "count.homes", 2), "2 Immobilien");
  assert.equal(translateCount("ko", "count.homes", 1), "매물 1건");
  assert.equal(translateCount("ru", "count.homes", 21), "21 объект");
});
