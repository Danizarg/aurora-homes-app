import { test } from "node:test";
import assert from "node:assert/strict";
import { translate } from "../i18n/core.ts";
import { languageOf, maybePlace, readsAsEnglish } from "./language.ts";
import { nextQuestion } from "./questions.ts";

test("German and Spanish are never read as English, whatever language the app is in", () => {
  for (const text of [
    "Wohnung in Berlin, bis 900 Euro",
    "Ich suche ein Haus mit Garten in Málaga",
    "zwei Zimmer in der Nähe vom Strand",
    "nein, kein Hund",
    "ich möchte meine Wohnung vermieten",
    "no quiero comprar, quiero alquilar",
    "un piso en Valencia con piscina",
    "busco casa cerca de la playa",
    "sí, un perro",
    "Quiero vender mi casa",
    "Я ищу квартиру в Мадриде",
    "أبحث عن شقة في مدريد",
    "マドリードのアパート",
  ]) {
    assert.equal(languageOf(text), "other", text);
    assert.equal(readsAsEnglish(text, "en"), false, text);
    assert.equal(readsAsEnglish(text, "de"), false, text);
  }
});

test("English stays English, with Spanish places in it", () => {
  for (const text of ["I want to rent in La Cala de Mijas", "villas near the beach in Málaga", "a flat in San Pedro de Alcántara", "show me everything", "2 bedrooms", "yes, a dog"]) {
    assert.equal(readsAsEnglish(text, "en"), true, text);
    assert.equal(readsAsEnglish(text, "es"), true, text);
  }
});

test("a bare name is unclear: English only in an English app, but a possible place everywhere", () => {
  assert.equal(languageOf("La Cala de Mijas"), "unclear");
  assert.equal(readsAsEnglish("Marbella", "en"), true);
  assert.equal(readsAsEnglish("Marbella", "de"), false);
  assert.equal(maybePlace("Marbella"), true);
  assert.equal(maybePlace("San Pedro de Alcántara"), true);
  assert.equal(maybePlace("Ferienwohnung"), false);
  assert.equal(maybePlace("500.000 €"), false);
});

test("every answer she offers as a button is understood in every language", () => {
  const t = (key: string) => translate("de", key);
  const price = (n: number) => String(n);
  const values = new Set<string>();
  for (const intent of [null, "buy", "rent", "stay"] as const) {
    const asked: string[] = [];
    for (let q = nextQuestion(intent, { currency: "EUR" }, asked, false, t, price); q; q = nextQuestion(intent, { currency: "EUR" }, asked, false, t, price)) {
      if (asked.includes(q.key)) break;
      asked.push(q.key);
      for (const o of q.options ?? []) values.add(o.value);
    }
  }
  assert.ok(values.size > 5);
  for (const value of values) assert.equal(readsAsEnglish(value, "de", true), true, value);
});
