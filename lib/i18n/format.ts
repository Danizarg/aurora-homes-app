/**
 * Numbers, prices, dates and counted things in the chosen language. Pure, apart from Intl.
 * React Native's engine has no Intl.PluralRules, so the plural rules of our languages are here.
 */
import { hasTranslation, translate, type Locale, type Params } from "./core.ts";

/** The regional form where the bare language would pick another continent's habits. */
const TAGS: Record<string, string> = { en: "en-GB", pt: "pt-PT", zh: "zh-CN" };
export const intlTag = (locale: Locale): string => TAGS[locale] ?? locale;
/** Always the Gregorian calendar: Persian would otherwise switch to its own, and our month grids would not match. */
const dateTag = (locale: Locale) => `${intlTag(locale)}-u-ca-gregory`;

export function formatNumber(value: number, locale: Locale, options?: Intl.NumberFormatOptions): string {
  try {
    return new Intl.NumberFormat(intlTag(locale), options).format(value);
  } catch {
    return String(value);
  }
}

/** Whole prices without cents: "€1,200", "1.200 €". */
export const formatPrice = (value: number, locale: Locale, currency = "EUR"): string =>
  formatNumber(value, locale, { style: "currency", currency, maximumFractionDigits: Number.isInteger(value) ? 0 : 2 });

export function formatDateIn(date: Date, locale: Locale, options: Intl.DateTimeFormatOptions): string {
  try {
    return new Intl.DateTimeFormat(dateTag(locale), options).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export type PluralCategory = "zero" | "one" | "two" | "few" | "many" | "other";

/** Which form a whole number takes (CLDR's rules for the languages in LOCALES). */
export function pluralCategory(locale: Locale, n: number): PluralCategory {
  const ten = n % 10;
  const hundred = n % 100;
  switch (locale) {
    case "zh":
    case "ja":
    case "ko":
      return "other";
    case "fr":
    case "hi":
    case "fa":
      return n === 0 || n === 1 ? "one" : "other";
    case "ru":
    case "uk":
      if (ten === 1 && hundred !== 11) return "one";
      return ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14) ? "few" : "many";
    case "pl":
      if (n === 1) return "one";
      return ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14) ? "few" : "many";
    case "cs":
      return n === 1 ? "one" : n >= 2 && n <= 4 ? "few" : "other";
    case "ro":
      if (n === 1) return "one";
      return n === 0 || (hundred >= 1 && hundred <= 19) ? "few" : "other";
    case "ar":
      if (n <= 2) return n === 0 ? "zero" : n === 1 ? "one" : "two";
      return hundred >= 3 && hundred <= 10 ? "few" : hundred >= 11 ? "many" : "other";
    default:
      return n === 1 ? "one" : "other";
  }
}

/**
 * A counted thing: `base` has one text per form ("count.homes.one", "count.homes.other", and
 * ".few", ".many"… where a language needs them). A missing form falls back to that language's
 * ".other", then to English. `{n}` is the number, written the language's way.
 */
export function translateCount(locale: Locale, base: string, n: number, params?: Params): string {
  const filled = { n: formatNumber(n, locale), ...params };
  for (const form of [pluralCategory(locale, n), "other"]) {
    const key = `${base}.${form}`;
    if (!hasTranslation(locale, key)) continue;
    const text = translate(locale, key, filled);
    // Russian's ".one" also counts 21, French's 0: "I found one home" is only true for 1.
    if (form === "one" && n !== 1 && translate(locale, key) === translate(locale, key, { n: "" }) && hasTranslation(locale, `${base}.other`)) continue;
    return text;
  }
  return translate("en", `${base}.${n === 1 ? "one" : "other"}`, filled);
}
