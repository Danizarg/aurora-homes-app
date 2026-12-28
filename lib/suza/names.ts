/**
 * What people call her. She is Zouza now; Suza, Suzi and Susi are her earlier names, and
 * speech recognition writes all of them in its own ways. Only a name used to address her,
 * at the start or the end of a sentence, is taken off: "in Susi" stays a place.
 */
const NAME = "(?:zouza|zuza|zooza|zousa|suza|souza|suzi|suzie|suzy|susi|susie|susy)";
const LEADING = new RegExp(`^\\s*(?:(?:hey|hi|hello|ok|okay|hallo|hola|oye|so)[\\s,]+)?${NAME}(?![\\p{L}'’-])[\\s,.!?:;–-]*`, "iu");
const TRAILING = new RegExp(`(?:[,;]\\s*|\\s+(?:please|thanks|thank you|bitte|gracias)[\\s,]+)${NAME}\\s*[.!?]*\\s*$`, "iu");

/** The sentence without her name in it; the sentence itself when there is nothing else. */
export function withoutName(text: string): string {
  const leading = text.replace(LEADING, "");
  const rest = leading.replace(TRAILING, "").trim();
  return rest || text.trim();
}

/** Someone only said her name, to get her attention. */
export function isOnlyName(text: string): boolean {
  return text.trim() !== "" && text.replace(LEADING, "").trim() === "";
}
