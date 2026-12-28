import assert from "node:assert/strict";
import { test } from "node:test";
import { heardAccess, heardFeatures, heardFee, heardNext, heardNumber, heardRentKind, heardSkip, heardYesNo } from "./spokenDetails.ts";
import { inEnglish, onlyNext, SPOKEN_LANGUAGES } from "./spokenWords.ts";

test("yes and no, and neither when both are said", () => {
  const said: [string, string, string][] = [
    ["ca", "sí", "no"], ["fr", "Oui, c'est ça.", "Non."], ["it", "sì certo", "no"], ["pt", "Sim.", "Não."], ["nl", "ja, klopt", "nee"],
    ["sv", "ja", "nej"], ["da", "ja", "nej"], ["nb", "ja", "nei"], ["fi", "kyllä", "ei"], ["pl", "tak", "nie"], ["cs", "ano", "ne"], ["ro", "da", "nu"],
    ["ru", "Да, верно", "Нет"], ["uk", "так", "ні"], ["el", "Ναι", "Όχι"], ["tr", "Evet.", "Hayır."], ["ar", "نعم", "لا"], ["fa", "بله", "نه"],
    ["hi", "हाँ", "नहीं"], ["zh", "是的", "不是"], ["ja", "はい", "いいえ"], ["ko", "네, 맞아요", "아니요"],
  ];
  assert.deepEqual(said.map(([l]) => l).sort(), [...SPOKEN_LANGUAGES].sort());
  for (const [l, yes, no] of said) {
    assert.equal(heardYesNo(inEnglish(yes, l)), true, `${l}: ${yes}`);
    assert.equal(heardYesNo(inEnglish(no, l)), false, `${l}: ${no}`);
  }
  assert.equal(heardYesNo(inEnglish("oui, non, attendez", "fr")), null);
});

test("numbers: digits, words, other digits, and large units", () => {
  const said: [string, string, number | null][] = [
    ["fr", "deux chambres", 2], ["fr", "1 200 euros", 1200], ["it", "1.200,50 euro", 1200.5], ["it", "un bagno", 1], ["pl", "trzy", 3], ["ru", "две", 2],
    ["ar", "٣", 3], ["ar", "خمسة أشخاص", 5], ["fa", "۱۲۰۰", 1200], ["hi", "२ लाख", 200000], ["ja", "15万円", 150000], ["ja", "15万5千円", 155000], ["ko", "120만원", 1200000],
    ["zh", "两个", 2], ["zh", "3000", 3000], ["tr", "on iki", 12], ["sv", "90 kvadratmeter", 90], ["it", "250 mila", 250000], ["fr", "deux ou trois", null], ["de", "zwei", 2],
  ];
  for (const [l, text, n] of said) assert.equal(heardNumber(inEnglish(text, l)), n, `${l}: ${text} -> "${inEnglish(text, l)}"`);
});

test("features, and never one that was denied", () => {
  const said: [string, string, string[]][] = [
    ["fr", "une piscine et une terrasse, pas de jardin", ["pool", "terrace"]], ["it", "piscina, senza garage", ["pool"]], ["tr", "havuz var, bahçe yok", ["pool"]],
    ["ja", "プールはありません、庭があります", ["garden"]], ["ko", "수영장 없음, 주차장", ["garage"]], ["fa", "استخر ندارد، تراس", ["terrace"]], ["hi", "पूल नहीं है, बगीचा", ["garden"]], ["zh", "没有泳池，有花园", ["garden"]], ["ru", "бассейн, без парковки", ["pool"]],
  ];
  for (const [l, text, f] of said) assert.deepEqual(heardFeatures(inEnglish(text, l)), f, `${l}: ${text} -> "${inEnglish(text, l)}"`);
});

test("who may use it, fees, kind of let, skipping", () => {
  for (const [l, text, a] of [["fr", "partagée avec les résidents", "shared"], ["it", "è privata", "private"], ["pl", "wspólny dla mieszkańców", "shared"], ["ar", "مشترك", "shared"], ["ja", "居住者の共用です", "shared"], ["tr", "özel değil, ortak", "shared"], ["ro", "deschis publicului", "public"], ["fr", "aucune idée précise", null]] as const)
    assert.equal(heardAccess(inEnglish(text, l)), a, `${l}: ${text}`);
  assert.deepEqual(heardFee(inEnglish("30 euros par mois", "fr")), { amount: 30, period: "month" });
  assert.deepEqual(heardFee(inEnglish("30 zł za wejście", "pl")), { amount: 30, period: "use" });
  assert.equal(heardRentKind(inEnglish("longue durée", "fr")), "rent_long");
  assert.equal(heardRentKind(inEnglish("短期", "ja")), "rent_holiday");
  assert.equal(heardSkip(inEnglish("je ne sais pas", "fr")), true);
});

test("a sentence without a known word is nothing, not a guess", () => {
  for (const l of SPOKEN_LANGUAGES) assert.equal(heardYesNo(inEnglish("xyzzy", l)), null, l);
  assert.equal(heardNext(inEnglish("attendez un moment", "fr")), false);
  assert.equal(onlyNext("Avanti.", "it"), true);
  assert.equal(onlyNext("la piscina è privata, avanti", "it"), false);
});
