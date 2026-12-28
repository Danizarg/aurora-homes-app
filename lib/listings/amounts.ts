// Amounts typed by an owner, whichever way they write thousands and decimals. Pure (Node-testable).

/** Arabic, Persian, Hindi and full-width digits (and their separators) as 0-9, so any keyboard works. */
export const latinDigits = (text: string): string =>
  text
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0966-\u096f]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/[\uff10-\uff19]/g, (d) => String(d.charCodeAt(0) - 0xff10))
    .replace(/\u066b/g, ".")
    .replace(/\u066c/g, ",");

/** "1.200", "1,200", "1 200,50", "€1200.5" → a number; blank or not a number → null. */
export function parseAmount(text: string): number | null {
  const digits = latinDigits(text).replace(/[^\d.,]/g, "");
  if (!/\d/.test(digits)) return null;
  const last = Math.max(digits.lastIndexOf("."), digits.lastIndexOf(","));
  if (last === -1) return Number(digits);
  const after = digits.slice(last + 1);
  // Three digits after a separator are thousands ("1.200"); one or two are cents ("99,5").
  if (after.length === 3 && !/^0/.test(digits)) return Number(digits.replace(/[.,]/g, ""));
  return Number(`${digits.slice(0, last).replace(/[.,]/g, "") || "0"}.${after}`);
}

export const amountText = (value: number | null | undefined): string => (value === null || value === undefined ? "" : String(value));
