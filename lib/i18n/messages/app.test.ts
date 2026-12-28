import assert from "node:assert/strict";
import { test } from "node:test";
import { heardDraft, heardNext, heardQuestions, heardSkip, heardYesNo } from "../../listings/spokenDetails.ts";
import { inEnglish, SPOKEN_LANGUAGES } from "../../listings/spokenWords.ts";
import { LOCALES } from "../core.ts";
import { translateCount } from "../format.ts";
import { MESSAGES } from "./index.ts";

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const others = LOCALES.map((l) => l.code).filter((c) => c !== "en");

test("every language has every text, with the same placeholders", () => {
  assert.equal(others.length, 24);
  for (const code of others) {
    const own = MESSAGES[code];
    for (const [key, text] of Object.entries(MESSAGES.en)) {
      assert.ok(own[key]?.trim(), `${code} ${key} is missing`);
      const counted = key.endsWith(".one");
      assert.deepEqual(placeholders(own[key]).filter((p) => !counted || p !== "n"), placeholders(text).filter((p) => !counted || p !== "n"), `${code} ${key}`);
    }
    for (const key of Object.keys(own)) assert.ok(MESSAGES.en[key] ?? MESSAGES.en[key.replace(/\.(zero|two|few|many)$/, ".other")], `${code} ${key} has no English text`);
  }
});

test("every counted text has both English forms", () => {
  const forms = Object.keys(MESSAGES.en).filter((k) => /\.(one|other)$/.test(k) && (k.startsWith("count.") || k.startsWith("say.")));
  assert.ok(forms.length > 10);
  for (const key of forms) assert.ok(MESSAGES.en[key.replace(/(one|other)$/, key.endsWith("one") ? "other" : "one")], key);
});

test("a count never says one for 21, or for none", () => {
  for (const code of others) for (const n of [0, 21, 101]) for (const base of ["count.homes", "say.found"]) assert.match(translateCount(code, base, n), /[\d\u0660-\u0669\u06f0-\u06f9]|لا/, `${code} ${base} ${n}: ${translateCount(code, base, n)}`);
});

test("she is called Zouza everywhere", () => {
  for (const [code, texts] of Object.entries(MESSAGES)) for (const [key, text] of Object.entries(texts)) assert.doesNotMatch(text, /\bSu[zs][aiy]\b/i, `${code} ${key}`);
});

test("the words she tells people to say are understood", () => {
  assert.deepEqual([...SPOKEN_LANGUAGES, "de", "es"].sort(), [...others].sort());
  const asked: [string, (h: string) => boolean][] = [
    ["voice.detailsIntro", heardSkip], ["voice.detailsDone", heardNext], ["voice.detailsOpen", heardNext], ["voice.blocked", heardDraft], ["voice.blocked", heardQuestions],
    ["voice.deposit", (h) => heardYesNo(h) === false], ["voice.advance", (h) => heardYesNo(h) === false], ["voice.charges", (h) => heardYesNo(h) === false],
    ["guide.photosFirst", heardNext], ["guide.photosAdded", heardNext], ["guide.review", heardNext], ["guide.reviewWait", heardNext],
  ];
  // The sentence itself holds the word to say, so reading the whole of it has to find that word.
  for (const code of SPOKEN_LANGUAGES) for (const [key, heard] of asked) {
    const parts = MESSAGES[code][key].split(/[\s,.;:!?"«»„“”‘’()¿؟،。、，「」]+/).filter(Boolean);
    const phrases = parts.flatMap((p, i) => [p, parts.slice(i, i + 2).join(" "), parts.slice(i, i + 3).join(" ")]);
    assert.ok(phrases.some((p) => heard(inEnglish(p, code))), `${code} ${key}: ${MESSAGES[code][key]}`);
  }
});
