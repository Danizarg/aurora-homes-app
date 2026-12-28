/**
 * Listing details shared by the website and the app: amenities and who may use them, rental
 * conditions and the total due at move-in, maximum occupancy, rent-to-own terms, the questions
 * Zouza asks before publishing, and the gallery order.
 *
 * Pure TypeScript with no imports, so the same file runs in Next.js, in React Native and under
 * `node --test`. The app keeps an identical copy at lib/listings/details.ts: change both.
 *
 * Rule this module exists to enforce: nothing here guesses a property fact. When something is
 * missing, unclear or contradictory it produces a question for the owner (a Confirmation), and a
 * listing with an unconfirmed question is not publishable (migration 0016 enforces the same).
 * Text is returned as message keys + params; the UI translates them (lib/i18n).
 */

/* ------------------------------------------------------------------ */
/* Amenities                                                            */
/* ------------------------------------------------------------------ */

export const AMENITY_KINDS = ["pool", "garden", "gym", "terrace", "parking", "other"] as const;
export type AmenityKind = (typeof AMENITY_KINDS)[number];

export const AMENITY_ACCESS = ["private", "shared", "public", "other"] as const;
export type AmenityAccess = (typeof AMENITY_ACCESS)[number];

export const FEE_PERIODS = ["month", "year", "use"] as const;
export type FeePeriod = (typeof FEE_PERIODS)[number];

export interface Amenity {
  kind: AmenityKind;
  /** Name for kind "other" (e.g. "Tennis court"). In the owner's language. */
  label?: string;
  /** null until the owner says who may use it. */
  access: AmenityAccess | null;
  /** The owner's own words for an "other" or unusual arrangement. */
  access_note?: string;
  /** Opening times, rules, waiting lists, age limits... */
  conditions?: string;
  /** A fee to use it, if any. Omit when there is none or it's included. */
  fee?: { amount: number; period: FeePeriod } | null;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 600): string | undefined => {
  if (typeof v !== "string") return undefined;
  const t = v.trim().slice(0, max);
  return t || undefined;
};
const num = (v: unknown): number | undefined => {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
};

/** Whatever came from the database or a form, as a clean list (unknown entries dropped). */
export function normalizeAmenities(input: unknown): Amenity[] {
  if (!Array.isArray(input)) return [];
  const out: Amenity[] = [];
  for (const raw of input.slice(0, 20)) {
    if (!isObj(raw)) continue;
    const kind = AMENITY_KINDS.find((k) => k === raw.kind);
    if (!kind) continue;
    const access = AMENITY_ACCESS.find((a) => a === raw.access) ?? null;
    const feeRaw = isObj(raw.fee) ? raw.fee : null;
    const feeAmount = feeRaw ? num(feeRaw.amount) : undefined;
    const feePeriod = feeRaw ? FEE_PERIODS.find((p) => p === feeRaw.period) : undefined;
    out.push({
      kind,
      label: str(raw.label, 80),
      access,
      access_note: str(raw.access_note),
      conditions: str(raw.conditions),
      fee: feeAmount !== undefined && feeAmount > 0 && feePeriod ? { amount: feeAmount, period: feePeriod } : null,
    });
  }
  return out;
}

/** The legacy yes/no columns the older clients still read, kept in step with the amenities list. */
export function legacyFlags(amenities: Amenity[]): { pool: boolean; garage: boolean } {
  return { pool: amenities.some((a) => a.kind === "pool"), garage: amenities.some((a) => a.kind === "parking") };
}

/* ------------------------------------------------------------------ */
/* Rental conditions and the total due at move-in                       */
/* ------------------------------------------------------------------ */

export interface UpfrontCharge {
  label: string;
  amount: number;
}

export function normalizeCharges(input: unknown): UpfrontCharge[] {
  if (!Array.isArray(input)) return [];
  const out: UpfrontCharge[] = [];
  for (const raw of input.slice(0, 12)) {
    if (!isObj(raw)) continue;
    const label = str(raw.label, 80);
    const amount = num(raw.amount);
    if (label && amount !== undefined && amount > 0) out.push({ label, amount: round2(amount) });
  }
  return out;
}

export interface MoveInInput {
  currency: string;
  rent: number | null | undefined;
  /** Fixed monthly utilities, if the owner charges them with the rent. */
  utilities_monthly?: number | null;
  deposit?: number | null;
  /** Months of rent paid before moving in, besides the deposit. */
  advance_rent_months?: number | null;
  /** True: those months include the first month's rent. */
  advance_includes_first_month?: boolean;
  upfront_charges?: UpfrontCharge[];
  /** Rent-to-own: the option fee, paid up front, so it is part of the move-in total. */
  option_fee?: number | null;
}

export type MoveInLineKey = "first_rent" | "advance_rent" | "first_utilities" | "deposit" | "option_fee" | "charge";

export interface MoveInLine {
  key: MoveInLineKey;
  amount: number;
  /** Months, for the rent lines. */
  months?: number;
  /** The owner's label, for "charge" lines. */
  label?: string;
}

export interface MoveInBreakdown {
  currency: string;
  lines: MoveInLine[];
  total: number;
  /** Message keys for problems the owner should fix (shown in the owner flow, never to tenants). */
  problems: string[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Itemised money due at move-in and its single total. The first month's rent is counted once:
 * either as its own line, or inside "rent in advance" when the owner says the advance includes it.
 */
export function moveInBreakdown(input: MoveInInput): MoveInBreakdown {
  const problems: string[] = [];
  const currency = /^[A-Z]{3}$/.test(input.currency) ? input.currency : "EUR";
  if (currency !== input.currency) problems.push("moveIn.problem.currency");
  const rent = num(input.rent);
  const lines: MoveInLine[] = [];
  if (rent === undefined || rent <= 0) {
    problems.push("moveIn.problem.rent");
    return { currency, lines, total: 0, problems };
  }
  const advance = num(input.advance_rent_months) ?? 0;
  if (advance < 0 || advance > 24) problems.push("moveIn.problem.advance");
  const months = Math.min(Math.max(advance, 0), 24);
  const includesFirst = input.advance_includes_first_month !== false;

  // One month in advance that is the first month is simply the first month's rent.
  if (months > 1 && includesFirst) {
    lines.push({ key: "advance_rent", amount: round2(rent * months), months });
  } else {
    lines.push({ key: "first_rent", amount: round2(rent), months: 1 });
    if (months > 0 && !includesFirst) lines.push({ key: "advance_rent", amount: round2(rent * months), months });
  }
  const utilities = num(input.utilities_monthly);
  if (utilities !== undefined && utilities > 0) lines.push({ key: "first_utilities", amount: round2(utilities) });
  const deposit = num(input.deposit);
  if (deposit !== undefined && deposit < 0) problems.push("moveIn.problem.deposit");
  if (deposit !== undefined && deposit > 0) lines.push({ key: "deposit", amount: round2(deposit) });
  const optionFee = num(input.option_fee);
  if (optionFee !== undefined && optionFee > 0) lines.push({ key: "option_fee", amount: round2(optionFee) });
  for (const c of normalizeCharges(input.upfront_charges ?? [])) lines.push({ key: "charge", amount: c.amount, label: c.label });

  const total = round2(lines.reduce((sum, l) => sum + l.amount, 0));
  return { currency, lines, total, problems };
}

/** Money with the listing's currency, in the reader's locale. */
export function formatMoney(amount: number, currency: string, locale = "en"): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}

/* ------------------------------------------------------------------ */
/* Rent-to-own                                                          */
/* ------------------------------------------------------------------ */

export interface RentToOwn {
  term_months: number;
  purchase_price: number;
  credit: { type: "full" | "partial"; percent?: number; monthly_amount?: number };
  option_fee?: number;
  /** True: the option fee is deducted from the purchase price when the option is exercised. */
  option_fee_credited?: boolean;
  /** Conditions of the purchase option, in the owner's words. */
  conditions?: string;
}

export function normalizeRentToOwn(input: unknown): RentToOwn | null {
  if (!isObj(input)) return null;
  const term = num(input.term_months);
  const price = num(input.purchase_price);
  const credit = isObj(input.credit) ? input.credit : {};
  const type = credit.type === "full" || credit.type === "partial" ? credit.type : null;
  if (!term || !price || !type) {
    // Keep a half-filled draft so the owner can finish it; the publish check refuses it.
    return {
      term_months: term ?? 0,
      purchase_price: price ?? 0,
      credit: { type: type ?? "partial", percent: num(credit.percent), monthly_amount: num(credit.monthly_amount) },
      option_fee: num(input.option_fee),
      option_fee_credited: input.option_fee_credited === true,
      conditions: str(input.conditions, 2000),
    };
  }
  return {
    term_months: Math.round(term),
    purchase_price: price,
    credit:
      type === "full"
        ? { type }
        : { type, percent: num(credit.percent), monthly_amount: num(credit.monthly_amount) },
    option_fee: num(input.option_fee),
    option_fee_credited: input.option_fee_credited === true,
    conditions: str(input.conditions, 2000),
  };
}

export interface RentToOwnSummary {
  monthly_rent: number;
  monthly_credit: number;
  term_months: number;
  total_credit: number;
  option_fee: number;
  option_fee_credited: boolean;
  purchase_price: number;
  /** What is left to pay to buy at the end of the term. */
  remaining_balance: number;
  problems: string[];
}

export function rentToOwnSummary(rent: number | null | undefined, terms: RentToOwn): RentToOwnSummary {
  const problems: string[] = [];
  const monthlyRent = num(rent) ?? 0;
  if (monthlyRent <= 0) problems.push("rto.problem.rent");
  if (!(terms.term_months > 0)) problems.push("rto.problem.term");
  if (!(terms.purchase_price > 0)) problems.push("rto.problem.price");
  let credit = 0;
  if (terms.credit.type === "full") credit = monthlyRent;
  else if (terms.credit.monthly_amount !== undefined) credit = terms.credit.monthly_amount;
  else if (terms.credit.percent !== undefined) credit = (monthlyRent * terms.credit.percent) / 100;
  else problems.push("rto.problem.credit");
  if (terms.credit.percent !== undefined && (terms.credit.percent < 0 || terms.credit.percent > 100)) problems.push("rto.problem.percent");
  if (credit > monthlyRent && monthlyRent > 0) problems.push("rto.problem.creditAboveRent");
  credit = round2(Math.max(0, Math.min(credit, monthlyRent || credit)));
  const optionFee = Math.max(0, num(terms.option_fee) ?? 0);
  const credited = terms.option_fee_credited === true;
  const totalCredit = round2(credit * Math.max(0, terms.term_months) + (credited ? optionFee : 0));
  if (terms.purchase_price > 0 && totalCredit > terms.purchase_price) problems.push("rto.problem.creditAbovePrice");
  return {
    monthly_rent: monthlyRent,
    monthly_credit: credit,
    term_months: terms.term_months,
    total_credit: totalCredit,
    option_fee: optionFee,
    option_fee_credited: credited,
    purchase_price: terms.purchase_price,
    remaining_balance: round2(Math.max(0, terms.purchase_price - totalCredit)),
    problems,
  };
}

/* ------------------------------------------------------------------ */
/* Questions before publishing                                          */
/* ------------------------------------------------------------------ */

export type ConfirmationStatus = "open" | "answered" | "confirmed";

export interface Confirmation {
  /** Stable id of what is being asked, e.g. "max_occupants" or "amenity_access:pool". */
  key: string;
  /** Message key + params, so the question can be shown in any language. */
  message: string;
  params?: Record<string, string | number>;
  /** The question as it was shown to the owner, in their language. */
  question?: string;
  answer?: string;
  status: ConfirmationStatus;
  created_at: string;
}

export function normalizeConfirmations(input: unknown): Confirmation[] {
  if (!Array.isArray(input)) return [];
  const out: Confirmation[] = [];
  for (const raw of input.slice(0, 40)) {
    if (!isObj(raw)) continue;
    const key = str(raw.key, 120);
    if (!key) continue;
    const status: ConfirmationStatus = raw.status === "answered" || raw.status === "confirmed" ? raw.status : "open";
    const params = isObj(raw.params)
      ? Object.fromEntries(
          Object.entries(raw.params).filter(([, v]) => typeof v === "string" || typeof v === "number"),
        ) as Record<string, string | number>
      : undefined;
    out.push({
      key,
      message: str(raw.message, 120) ?? "confirm.generic",
      params,
      question: str(raw.question, 600),
      answer: str(raw.answer, 1000),
      status,
      created_at: str(raw.created_at, 40) ?? new Date(0).toISOString(),
    });
  }
  return out;
}

/** The facts this module looks at. Both apps' listing shapes fit it. */
export interface DetailsSubject {
  mode: string;
  bedrooms?: number | null;
  bathrooms?: number | null;
  size_m2?: number | null;
  furnished?: boolean | null;
  pets_allowed?: boolean | null;
  sea_view?: boolean | null;
  price_monthly?: number | null;
  amenities: Amenity[];
  max_occupants?: number | null;
  rental_conditions_declared?: boolean;
  rent_to_own?: RentToOwn | null;
  /** Everything the owner wrote in their own words: notes, rules, other details, description. */
  free_text?: string;
}

export const isRentalMode = (mode: string) => mode === "rent" || mode === "stay" || mode === "live";

/** Words that mean an amenity, in the languages owners write in most (en, es, de, fr, it, nl, pt, ca). */
const AMENITY_WORDS: Record<Exclude<AmenityKind, "other">, RegExp> = {
  pool: /\b(pool|swimming|piscina|schwimmbad|schwimmbecken|piscine|zwembad)\b|\bpool\b/i,
  garden: /\b(garden|gardens|jard[ií]n|jardines|garten|jardin|giardino|tuin|jardim|jard[ií])\b/i,
  gym: /\b(gym|gimnasio|fitness(raum|studio)?|salle de sport|palestra|sportschool|gin[aá]sio)\b/i,
  terrace: /\b(terrace|terraza|terrasse|terrazza|terras|terra[cç]o|roof ?top|azotea|dachterrasse)\b/i,
  parking: /\b(parking|garage|car ?port|aparcamiento|plaza de garaje|garaje|stellplatz|tiefgarage|parcheggio|parkeerplaats|estacionamento|lugar de garagem)\b/i,
};

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6,
  ein: 1, eine: 1, zwei: 2, drei: 3, vier: 4, "fünf": 5, sechs: 6,
};

function mentionedNumber(text: string, nouns: string): number | null {
  const re = new RegExp(`\\b(\\d{1,2}|${Object.keys(NUMBER_WORDS).join("|")})[\\s-]*(?:${nouns})`, "gi");
  const found = new Set<number>();
  for (const m of text.matchAll(re)) {
    const raw = m[1].toLowerCase();
    const n = /^\d+$/.test(raw) ? Number(raw) : NUMBER_WORDS[raw];
    if (n) found.add(n);
  }
  return found.size === 1 ? [...found][0] : null;
}

function mentionedSize(text: string): number | null {
  const found = new Set<number>();
  for (const m of text.matchAll(/\b(\d{2,4})\s*(?:m2|m²|sqm|square met|metros|quadratmeter|qm)\b/gi)) found.add(Number(m[1]));
  return found.size === 1 ? [...found][0] : null;
}

const now = () => new Date().toISOString();
const q = (key: string, message: string, params?: Record<string, string | number>): Confirmation => ({
  key,
  message,
  params,
  status: "open",
  created_at: now(),
});

/**
 * What Zouza must ask before this listing can be published. Deterministic: the same listing
 * gives the same questions. An AI pass may add more questions, never answers.
 * Also returns amenities that the owner's text mentions but the list lacks, added with access
 * unknown so the question has something to attach to.
 */
export function findGaps(subject: DetailsSubject): { questions: Confirmation[]; amenities: Amenity[] } {
  const questions: Confirmation[] = [];
  const amenities = [...subject.amenities];
  const text = (subject.free_text ?? "").toLowerCase();
  const rental = isRentalMode(subject.mode);

  for (const [kind, re] of Object.entries(AMENITY_WORDS) as [Exclude<AmenityKind, "other">, RegExp][]) {
    if (re.test(text) && !amenities.some((a) => a.kind === kind)) amenities.push({ kind, access: null });
  }
  for (const a of amenities) {
    if (!a.access) {
      questions.push(q(`amenity_access:${a.kind}${a.kind === "other" && a.label ? `:${a.label}` : ""}`, `confirm.amenityAccess.${a.kind}`, a.label ? { name: a.label } : undefined));
    }
  }

  if (rental) {
    if (!subject.max_occupants) questions.push(q("max_occupants", "confirm.maxOccupants"));
    if (!subject.rental_conditions_declared) questions.push(q("rental_conditions", "confirm.rentalConditions"));
  }

  if (subject.rent_to_own) {
    const s = rentToOwnSummary(subject.price_monthly, subject.rent_to_own);
    if (s.problems.length > 0) questions.push(q("rent_to_own", "confirm.rentToOwn"));
  }

  // Contradictions between the form and the owner's own words.
  if (text) {
    const beds = mentionedNumber(text, "bedrooms?|beds?\\b|dormitorios?|habitaciones?|schlafzimmer|chambres?");
    if (beds !== null && subject.bedrooms != null && beds !== subject.bedrooms) {
      questions.push(q("contradiction:bedrooms", "confirm.contradiction.bedrooms", { form: subject.bedrooms, text: beds }));
    }
    const baths = mentionedNumber(text, "bathrooms?|baths?\\b|ba[ñn]os?|badezimmer|bäder|salles? de bain");
    if (baths !== null && subject.bathrooms != null && baths !== subject.bathrooms) {
      questions.push(q("contradiction:bathrooms", "confirm.contradiction.bathrooms", { form: subject.bathrooms, text: baths }));
    }
    const size = mentionedSize(text);
    if (size !== null && subject.size_m2 && Math.abs(size - subject.size_m2) > Math.max(5, subject.size_m2 * 0.1)) {
      questions.push(q("contradiction:size", "confirm.contradiction.size", { form: subject.size_m2, text: size }));
    }
    const unfurnished = /\b(unfurnished|not furnished|sin amueblar|no amueblad[oa]|unm[öo]bliert|non meubl[ée])\b/.test(text);
    const furnished = !unfurnished && /\b(fully furnished|furnished|amueblad[oa]|m[öo]bliert|meubl[ée])\b/.test(text);
    if ((unfurnished && subject.furnished === true) || (furnished && subject.furnished === false)) {
      questions.push(q("contradiction:furnished", "confirm.contradiction.furnished"));
    }
    const noPets = /\b(no pets|pets not allowed|sin mascotas|no se admiten mascotas|keine haustiere|haustiere nicht erlaubt)\b/.test(text);
    const pets = !noPets && /\b(pets? (are )?(welcome|allowed|ok)|se admiten mascotas|mascotas permitidas|haustiere (erlaubt|willkommen))\b/.test(text);
    if ((noPets && subject.pets_allowed === true) || (pets && subject.pets_allowed === false)) {
      questions.push(q("contradiction:pets", "confirm.contradiction.pets"));
    }
  }

  return { questions, amenities };
}

/**
 * Keeps what the owner already answered or confirmed, adds new questions, and drops open
 * questions that no longer apply (the owner fixed the field directly).
 */
export function mergeConfirmations(existing: Confirmation[], found: Confirmation[]): Confirmation[] {
  const byKey = new Map(existing.map((c) => [c.key, c]));
  const out: Confirmation[] = [];
  const foundKeys = new Set(found.map((f) => f.key));
  for (const c of existing) {
    if (c.status !== "open" || foundKeys.has(c.key)) out.push(c);
  }
  for (const f of found) if (!byKey.has(f.key)) out.push(f);
  return out;
}

/**
 * Why this listing cannot be published yet, as the same keys migration 0016 raises.
 * Empty = publishable.
 */
export function publishBlockers(subject: DetailsSubject & { confirmations: Confirmation[] }): string[] {
  const out: string[] = [];
  const rental = isRentalMode(subject.mode);
  if (rental && !subject.max_occupants) out.push("confirm_max_occupants");
  if (rental && !subject.rental_conditions_declared) out.push("confirm_rental_conditions");
  if (subject.amenities.some((a) => !a.access)) out.push("confirm_amenity_access");
  if (subject.rent_to_own) {
    const t = subject.rent_to_own;
    const creditOk =
      t.credit.type === "full" || t.credit.percent !== undefined || t.credit.monthly_amount !== undefined;
    if (subject.mode !== "rent" || !(t.term_months > 0) || !(t.purchase_price > 0) || !creditOk || !subject.price_monthly) {
      out.push("confirm_rent_to_own");
    }
  }
  if (subject.confirmations.some((c) => c.status !== "confirmed")) out.push("confirmations_pending");
  return out;
}

/** Maps a database error message onto one of the publish-check keys, if it is one. */
export function publishBlockerFromError(message: string | undefined | null): string | null {
  const keys = ["confirm_max_occupants", "confirm_rental_conditions", "confirm_amenity_access", "confirm_rent_to_own", "confirmations_pending"];
  return keys.find((k) => message?.includes(k)) ?? null;
}

/* ------------------------------------------------------------------ */
/* Gallery order                                                        */
/* ------------------------------------------------------------------ */

export const PHOTO_CATEGORIES = [
  "facade_view",
  "entrance",
  "living_room",
  "kitchen",
  "terrace_garden",
  "bedroom",
  "complex_area",
  "pool",
  "parking",
  "bathroom",
  "other",
] as const;
export type PhotoCategory = (typeof PHOTO_CATEGORIES)[number];

/** The owner's order: façade or standout view first, parking last; everything else after. */
export const GALLERY_ORDER: PhotoCategory[] = [
  "facade_view",
  "entrance",
  "living_room",
  "kitchen",
  "terrace_garden",
  "bedroom",
  "complex_area",
  "pool",
  "parking",
];

export const asPhotoCategory = (v: unknown): PhotoCategory | null =>
  PHOTO_CATEGORIES.find((c) => c === v) ?? null;

/**
 * Sorts photos into the gallery order. Photos without a category, bathrooms and "other" keep
 * their relative order and go after the ordered groups. Stable: equal photos keep upload order.
 */
export function orderPhotos<T extends { category?: string | null }>(photos: T[]): T[] {
  const rank = (p: T) => {
    const i = GALLERY_ORDER.indexOf(p.category as PhotoCategory);
    return i === -1 ? GALLERY_ORDER.length : i;
  };
  return photos
    .map((p, i) => ({ p, i }))
    .sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i)
    .map(({ p }) => p);
}

/** Index of a sensible cover: the first façade or view photo, else the first photo. */
export function suggestCover<T extends { category?: string | null }>(ordered: T[]): number {
  const i = ordered.findIndex((p) => p.category === "facade_view");
  return i === -1 ? 0 : i;
}
