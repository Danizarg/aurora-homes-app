/**
 * Interface languages and the translate function, shared by the website and the app (identical
 * copy in the app at lib/i18n/core.ts). Pure TypeScript, no framework imports.
 *
 * English (messages/en.ts) is the source and the fallback: a key missing from a language shows
 * the English text, never the key. Owners' own words (descriptions, other details, answers) are
 * never run through this: they stay in the language they were written in.
 */
import { MESSAGES } from "./messages/index.ts";

export interface LocaleInfo {
  code: string;
  /** The language's own name. */
  name: string;
  /** English name, for search in the selector. */
  english: string;
  rtl?: boolean;
}

/** Major European languages first (Spain-first product), then the rest of the world. */
export const LOCALES: LocaleInfo[] = [
  { code: "en", name: "English", english: "English" },
  { code: "es", name: "Español", english: "Spanish" },
  { code: "ca", name: "Català", english: "Catalan" },
  { code: "de", name: "Deutsch", english: "German" },
  { code: "fr", name: "Français", english: "French" },
  { code: "it", name: "Italiano", english: "Italian" },
  { code: "pt", name: "Português", english: "Portuguese" },
  { code: "nl", name: "Nederlands", english: "Dutch" },
  { code: "pl", name: "Polski", english: "Polish" },
  { code: "sv", name: "Svenska", english: "Swedish" },
  { code: "da", name: "Dansk", english: "Danish" },
  { code: "nb", name: "Norsk bokmål", english: "Norwegian" },
  { code: "fi", name: "Suomi", english: "Finnish" },
  { code: "cs", name: "Čeština", english: "Czech" },
  { code: "ro", name: "Română", english: "Romanian" },
  { code: "el", name: "Ελληνικά", english: "Greek" },
  { code: "ru", name: "Русский", english: "Russian" },
  { code: "uk", name: "Українська", english: "Ukrainian" },
  { code: "tr", name: "Türkçe", english: "Turkish" },
  { code: "ar", name: "العربية", english: "Arabic", rtl: true },
  { code: "fa", name: "فارسی", english: "Persian", rtl: true },
  { code: "hi", name: "हिन्दी", english: "Hindi" },
  { code: "zh", name: "中文（简体）", english: "Chinese (Simplified)" },
  { code: "ja", name: "日本語", english: "Japanese" },
  { code: "ko", name: "한국어", english: "Korean" },
];

export type Locale = string;
export const DEFAULT_LOCALE = "en";
export const LOCALE_COOKIE = "zouza_locale";

export const isLocale = (v: unknown): v is Locale => typeof v === "string" && LOCALES.some((l) => l.code === v);
export const isRtl = (locale: Locale) => LOCALES.find((l) => l.code === locale)?.rtl === true;
export const localeName = (locale: Locale) => LOCALES.find((l) => l.code === locale)?.name ?? locale;

/** The first supported language in a preference list ("de-AT", "pt-BR", "zh-Hans-CN" all map). */
export function resolveLocale(preferences: readonly (string | null | undefined)[]): Locale {
  for (const pref of preferences) {
    if (!pref) continue;
    const base = pref.toLowerCase().split(/[-_]/)[0];
    const mapped = base === "no" || base === "nn" ? "nb" : base;
    if (isLocale(mapped)) return mapped;
  }
  return DEFAULT_LOCALE;
}

export type Params = Record<string, string | number>;

function fill(text: string, params?: Params): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
}

/** The text for `key` in `locale`, English if that language lacks it, the key itself if nobody has it. */
export function translate(locale: Locale, key: string, params?: Params): string {
  const own = MESSAGES[locale]?.[key];
  if (own !== undefined) return fill(own, params);
  const en = MESSAGES.en[key];
  return fill(en ?? key, params);
}

/** True when this language has its own text for the key (false = the English fallback shows). */
export const hasTranslation = (locale: Locale, key: string) => MESSAGES[locale]?.[key] !== undefined;

export type Translate = (key: string, params?: Params) => string;
export const translator = (locale: Locale): Translate => (key, params) => translate(locale, key, params);
