// Forgiving readers for spoken answers about the listing details, in English, German and Spanish.
// Every one returns null when unsure, so Zouza asks again instead of writing down a guess.
import type { AmenityAccess, FeePeriod } from "./details.ts";
import { spokenNumber, spokenYesNo } from "../suza/spoken.ts";

/** Also German and Spanish for "a": a number only when nothing else in the answer is one. */
const ARTICLES: Record<string, number> = { ein: 1, eins: 1, eine: 1, einen: 1, einer: 1, uno: 1, una: 1, un: 1 };
const WORDS: Record<string, number> = {
  null: 0, cero: 0,
  zwei: 2, dos: 2, drei: 3, tres: 3, vier: 4, cuatro: 4, "fünf": 5, cinco: 5, sechs: 6, seis: 6,
  sieben: 7, siete: 7, acht: 8, ocho: 8, neun: 9, nueve: 9, zehn: 10, diez: 10, elf: 11,
  "zwölf": 12, doce: 12, vierundzwanzig: 24, veinticuatro: 24, "sechsunddreißig": 36, hundert: 100, cien: 100, tausend: 1000, mil: 1000,
};

/** The one number in the answer, digits or words; decimals either way round ("1.200,50", "1,200.50"). */
export function heardNumber(text: string): number | null {
  // "1.200,50" and "99,5": a comma with one or two digits after it is a decimal comma.
  const plain = text
    .replace(/(\d[\d.]*),(\d{1,2})(?!\d)/g, (_, whole: string, cents: string) => `${whole.replace(/\./g, "")}.${cents}`)
    .replace(/(\d)\s*(?:millionen|mio\.?|millones|mill[oó]n)(?!\p{L})/giu, "$1 million")
    .replace(/(\d)\s*(?:tausend|mil)(?!\p{L})/giu, "$1 thousand");
  if (/\d/.test(plain)) return spokenNumber(plain);
  const words = plain.toLowerCase().split(/[^a-zäöüßáéíóúñ]+/);
  const found = new Set(words.filter((w) => Object.hasOwn(WORDS, w)).map((w) => WORDS[w]));
  if (found.size > 0) return found.size === 1 ? [...found][0] : null;
  const article = words.find((w) => Object.hasOwn(ARTICLES, w));
  return spokenNumber(plain) ?? (article ? 1 : null);
}

const NO = /\b(no|nope|nah|not|none|nothing|never|nein|nicht|kein|keine|keinen|nichts|nada|ningun[oa]?|ningún|tampoco)\b/i;
const YES = /(?:^|[^\p{L}])(yes|yeah|yep|yup|sure|correct|right|exactly|ja|genau|stimmt|richtig|sí|si|claro|correcto|exacto|vale)(?=$|[^\p{L}])/iu;

const NOT_RIGHT = /\b(not|isn'?t|wasn'?t|nicht|no es|no est[aá])\s+(quite\s+|ganz\s+)?(right|correct|richtig|korrekt|correcto|bien)\b/i;

export function heardYesNo(text: string): boolean | null {
  if (NOT_RIGHT.test(text)) return false;
  const no = NO.test(text);
  const yes = YES.test(text);
  if (no && yes) return null; // "yes, no wait": ask again
  if (no) return false;
  if (yes) return true;
  return spokenYesNo(text);
}

/** "I don't know", "skip that": the question stays open rather than answered. */
export const heardSkip = (text: string) =>
  /(?<!\p{L})(skip|later|not sure|don'?t know|do not know|no idea|leave it|weiß (es |ich )?nicht|keine ahnung|später|überspringen|no (lo )?s[eé]|m[aá]s tarde|saltar)(?!\p{L})/iu.test(text);

const ACCESS: Record<Exclude<AmenityAccess, "other">, RegExp> = {
  private: /\b(private|privately|exclusive|exclusively|only (?:for )?(?:this|our|my|the) (?:home|house|flat|apartment|place|property)|just (?:for )?(?:this|our|my|the) (?:home|house|flat|apartment|place)|privat|private[rsn]?|exklusiv|nur (?:für )?diese\w* (?:wohnung|haus)|privad[oa]|exclusiv[oa]|solo (?:para )?(?:esta|este|la) (?:casa|vivienda|piso))(?!\p{L})/giu,
  shared: /\b(shared|communal|community|residents?|neighbou?rs?|building|complex|urbani[sz]ation|geteilt|gemeinschaft\w*|gemeinsam|bewohner\w*|nachbarn|anlage|compartid[oa]|comunitari[oa]|comunidad|vecinos|residentes|edificio|urbanizaci[oó]n)(?!\p{L})/giu,
  public: /(?<!\p{L})(public|open to (?:anyone|anybody|everyone|everybody)|öffentlich\w*|públic[oa]|public[oa])(?!\p{L})/giu,
};

/**
 * Who may use it, if the answer names exactly one group. "Not private, shared" is shared; "everyone
 * can use it" names nobody (everyone in the building?), so it is asked again.
 */
export function heardAccess(text: string): Exclude<AmenityAccess, "other"> | null {
  const said = text.replace(/\b(?:not|isn'?t|is not|nicht|no es|no)\s+(?:a\s+|un\s+|una\s+)?(?:private|privat|privad[oa]|shared|geteilt|compartid[oa]|public|öffentlich|públic[oa])(?!\p{L})/giu, " ");
  const hits = (Object.keys(ACCESS) as Exclude<AmenityAccess, "other">[]).filter((k) => said.search(ACCESS[k]) >= 0);
  return hits.length === 1 ? hits[0] : null;
}

/** "There is no pool": the amenity itself doesn't exist. */
export const heardAbsent = (text: string) =>
  /\b(there is no|there's no|there isn'?t|there is not|(?:we|i) don'?t have|(?:we|i) have no|it doesn'?t have|es gibt kein\w*|gibt es nicht|(?:wir )?haben kein\w*|no hay|no tenemos|no tiene)\b/i.test(text);

const PERIOD: [FeePeriod, RegExp][] = [
  ["month", /\b(a|per|every|each|pro|im|al|por|cada) (month|monat|mes)\b|\b(monthly|monatlich|mensual(es)?)\b/i],
  ["year", /\b(a|per|every|each|pro|im|al|por|cada) (year|jahr|año)(?!\p{L})|\b(yearly|annually|jährlich|anual(es)?)\b/iu],
  ["use", /\b(a|per|every|each|pro|por|cada) (use|visit|time|session|nutzung|besuch|uso|visita|vez)\b/i],
];

/** A fee only when both the amount and how often were said. */
export function heardFee(text: string): { amount: number; period: FeePeriod } | null {
  const period = PERIOD.find(([, re]) => re.test(text))?.[0];
  const amount = /\d/.test(text) ? heardNumber(text) : null;
  return period && amount !== null && amount > 0 ? { amount, period } : null;
}

/** "Agency fee 300 euros" → { label: "Agency fee", amount: 300 }. Both parts, or nothing. */
export function heardCharge(text: string): { label: string; amount: number } | null {
  const amounts = text.match(/\d[\d.,]*/g);
  if (amounts?.length !== 1) return null;
  const amount = heardNumber(text);
  const label = text
    .replace(/(?:€|\$|£)?\s*\d[\d.,]*\s*(?:€|\$|£|euros?\b|eur\b|pounds?\b|dollars?\b|francs?\b|franken\b)?/i, " ")
    .replace(/^[\s,.:;-]*(?:yes|yeah|ja|sí|si|also|and|und|y|there(?:'s| is)|es gibt|hay)(?!\p{L})[\s,]*/iu, "")
    .replace(/^(?:an?|the|eine?n?|die|der|das|una?|la|el)\s+/i, "")
    .replace(/\s+(?:of|is|costs?|for|von|kostet|beträgt|de|son|es)\s*[.,!]*\s*$/i, "")
    .replace(/[\s.,:;!-]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return label.length >= 3 && amount !== null && amount > 0 ? { label: label[0].toUpperCase() + label.slice(1, 80), amount } : null;
}

/** "Next", "done", "looks good": on to the following step. */
export const heardNext = (text: string) =>
  /(?<!\p{L})(next|continue|go on|done|ready|that'?s it|that is it|looks good|carry on|move on|ok|okay|yes|yeah|weiter|fertig|nächster?s?|passt|in ordnung|ja|siguiente|continuar|sigue|listo|vale|adelante|sí|si)(?!\p{L})/iu.test(text);

/** Only the word for moving on, so an answer such as "yes" is never taken for it. */
export const heardOnlyNext = (text: string) => /^\P{L}*(next|continue|move on|go on|weiter|siguiente|continuar)\P{L}*$/iu.test(text);

export const heardDraft = (text: string) => /(?<!\p{L})(draft|entwurf|borrador)(?!\p{L})/iu.test(text);
export const heardQuestions = (text: string) => /(?<!\p{L})(questions?|answers?|go through|fragen|antworten|preguntas?|respuestas?)(?!\p{L})/iu.test(text);
export const heardPublish = (text: string) =>
  /(?<!\p{L})(publish|post|go live|do it|go ahead|sure|yes|yeah|veröffentlich\p{L}*|mach das|gerne?|ja|publica\p{L}*|adelante|hazlo|sí|si)(?!\p{L})/iu.test(text) && heardYesNo(text) !== false;

export type HeardFeature = "pool" | "seaView" | "terrace" | "garden" | "furnished" | "garage";
const FEATURES: Record<HeardFeature, RegExp> = {
  pool: /(?<!\p{L})(pool|schwimmbad|piscina)(?!\p{L})/iu,
  seaView: /(?<!\p{L})(sea|ocean|meerblick|meer|mar)(?!\p{L})/iu,
  terrace: /(?<!\p{L})(terrace|balcony|terrasse|balkon|terraza|balc[oó]n)(?!\p{L})/iu,
  garden: /(?<!\p{L})(garden|garten|jard[ií]n)(?!\p{L})/iu,
  furnished: /(?<!\p{L})(furnished|m[öo]bliert|amueblad[oa])(?!\p{L})/iu,
  garage: /(?<!\p{L})(parking|garage|parkplatz|stellplatz|garaje|aparcamiento)(?!\p{L})/iu,
};

/** The features named, leaving out the ones denied ("no pool, but a garden"). null: nothing usable was said. */
export function heardFeatures(text: string): HeardFeature[] | null {
  const said = text.replace(/(?<!\p{L})(?:no|not|without|kein\p{L}*|nicht|ohne|sin)\s+(?:an?\s+|un[ao]?\s+)?\p{L}+/giu, " ");
  const found = (Object.keys(FEATURES) as HeardFeature[]).filter((k) => FEATURES[k].test(said));
  if (found.length > 0) return found;
  return NO.test(text) || /(?<!\p{L})(without|ohne|sin)(?!\p{L})/iu.test(text) ? [] : null;
}

/** Long let or holiday stay. */
export function heardRentKind(text: string): "rent_long" | "rent_holiday" | null {
  const holiday = /holiday|vacation|short|ferien|urlaub|kurz|vacacional|vacaciones|corta/i.test(text);
  const long = /long|lang|dauerhaft|larga|habitual/i.test(text);
  return holiday === long ? null : holiday ? "rent_holiday" : "rent_long";
}
