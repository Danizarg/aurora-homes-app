/** The chosen language, as each speech service wants it written. Pure. */

const TAGS: Record<string, string> = {
  en: "en-GB", es: "es-ES", ca: "ca-ES", de: "de-DE", fr: "fr-FR", it: "it-IT", pt: "pt-PT", nl: "nl-NL", pl: "pl-PL",
  sv: "sv-SE", da: "da-DK", nb: "nb-NO", fi: "fi-FI", cs: "cs-CZ", ro: "ro-RO", el: "el-GR", ru: "ru-RU", uk: "uk-UA",
  tr: "tr-TR", ar: "ar-SA", fa: "fa-IR", hi: "hi-IN", zh: "zh-CN", ja: "ja-JP", ko: "ko-KR",
};

/** For voices on the device and the browser's speech recognition. */
export const speechTag = (locale: string): string => TAGS[locale] ?? locale;

/** Two letters, for transcription. Norwegian Bokmål goes by plain Norwegian there. */
export const transcriptionLanguage = (locale: string): string => (locale === "nb" ? "no" : locale);

/** Whether a device voice ("de-DE", "de_AT", "no-NO") speaks this language. */
export function speaks(voiceLanguage: string | undefined, locale: string): boolean {
  const base = voiceLanguage?.toLowerCase().split(/[-_]/)[0];
  return base === locale || (locale === "nb" && base === "no");
}
