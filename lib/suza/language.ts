/**
 * The on-device parser (parse.ts) only knows English. Read as English, "Wohnung in Berlin, bis
 * 900" or "no quiero comprar" come out wrong, and a wrong filter is worse than none. So a
 * sentence is only parsed when it is English; anything else goes to the planner on the server,
 * which knows every language of the app. Pure.
 */

const words = (list: string) => new Set(list.split(" "));

const ENGLISH = words(
  "i i'm i'd i've im the an and with without want wanna need looking look find buy buying rent renting sell selling live move show me my near within close " +
    "bedroom bedrooms bed beds bath baths bathroom bathrooms apartment apartments flat flats house houses home homes property properties month year week " +
    "sea beach everything anything anywhere somewhere please yes yeah where what which how is are there it for from under below up least about around city " +
    "pet pets dog dogs cat cats garden parking furnished cheap cheaper bigger smaller short long term stay guest guests people next possible soon flexible " +
    "doesn't don't matter saved filters filter map list open first zoom out more less own to of"
);
// Words shared with English ("in", "an", "a", "no", "pool", "villa") and the articles of Spanish place
// names ("La Cala de Mijas") say nothing about the language, so they are in neither list.
const GERMAN = words(
  "ich wir suche suchen möchte möchten brauche ein eine einen einem einer und oder mit ohne nicht kein keine keinen nur etwas wohnung wohnungen haus häuser " +
    "ferienwohnung ferienhaus mieten miete mietwohnung kaufen verkaufen vermieten zimmer schlafzimmer badezimmer bad strand meer meerblick nähe nahe bis für " +
    "der das den dem des zur zum vom beim ist sind monat monate jahr woche wochen zeig zeige zeigen mir mich alles urlaub garten schwimmbad parkplatz " +
    "ja nein bitte danke hund katze günstig günstiger größer kleiner irgendwo egal möbliert langfristig kurzfristig auf nach über unter höchstens mindestens hallo"
);
const SPANISH = words(
  "quiero quisiera queremos busco buscamos buscando necesito un una unos unas y o con sin para por en es son piso pisos casa casas apartamento apartamentos " +
    "vivienda viviendas chalet alquilar alquiler comprar compra vender venta habitación habitaciones dormitorio dormitorios baño baños playa mar cerca hasta " +
    "mes meses año semana semanas muéstrame enséñame muestra todo todos todas vacaciones jardín piscina sí hola gracias perro gato barato más menos donde dónde " +
    "cualquier sitio amueblado mascotas temporada larga corta estancia mi me gustaría desde entre personas huéspedes"
);

/** Letters no English sentence is written in. */
const OTHER_SCRIPT = /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

export type SpokenIn = "english" | "other" | "unclear";

export function languageOf(text: string): SpokenIn {
  if (OTHER_SCRIPT.test(text)) return "other";
  const said = text.toLowerCase().replace(/’/g, "'").match(/[\p{L}']+/gu) ?? [];
  const count = (list: Set<string>) => said.filter((w) => list.has(w)).length;
  const english = count(ENGLISH);
  const foreign = Math.max(count(GERMAN), count(SPANISH));
  if (foreign > english) return "other";
  return english > 0 ? "english" : "unclear";
}

/**
 * Whether the English parser may read this. With the app in English, a sentence that shows no
 * language ("Marbella", "2 + pool") is taken as English; with the app in another language it isn't.
 * The answers she offers as buttons carry English commands, whatever their label says.
 */
export function readsAsEnglish(text: string, locale: string, tapped = false): boolean {
  const language = languageOf(text);
  return language === "english" || (language === "unclear" && (tapped || locale === "en"));
}

/** Only a name, like "Marbella" or "San Pedro de Alcántara": worth looking up on the map in any language. */
export function maybePlace(text: string): boolean {
  return languageOf(text) === "unclear" && /^[\p{L}][\p{L}'’.\- ]{1,40}(,\s*[\p{L} ]+)?$/u.test(text.trim()) && text.trim().split(/\s+/).length <= 5;
}
