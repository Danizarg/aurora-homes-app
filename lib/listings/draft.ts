/**
 * The editable listing details (migration 0015) as one value the wizard and the dashboard editor
 * share, and the conversions to and from database rows. Client-safe, no server imports.
 */
import {
  findGaps,
  legacyFlags,
  mergeConfirmations,
  moveInBreakdown,
  normalizeAmenities,
  normalizeCharges,
  normalizeConfirmations,
  normalizeRentToOwn,
  publishBlockers,
  type Amenity,
  type Confirmation,
  type RentToOwn,
  type UpfrontCharge,
} from "./details.ts";

export interface DetailsValue {
  other_details: string;
  amenities: Amenity[];
  currency: string;
  deposit: number | null;
  utilities_monthly: number | null;
  advance_rent_months: number | null;
  advance_includes_first_month: boolean;
  upfront_charges: UpfrontCharge[];
  rental_conditions: string;
  rental_conditions_declared: boolean;
  max_occupants: number | null;
  rent_to_own: RentToOwn | null;
  /** What the owner answered or confirmed. Open questions are derived, not stored here. */
  responses: Confirmation[];
}

export const CURRENCIES = ["EUR", "GBP", "USD", "CHF", "SEK", "NOK", "DKK", "PLN", "CZK", "RON", "HUF", "TRY", "AED", "MAD"] as const;

export function emptyDetails(rentToOwn = false): DetailsValue {
  return {
    other_details: "",
    amenities: [],
    currency: "EUR",
    deposit: null,
    utilities_monthly: null,
    advance_rent_months: null,
    advance_includes_first_month: true,
    upfront_charges: [],
    rental_conditions: "",
    rental_conditions_declared: false,
    max_occupants: null,
    rent_to_own: rentToOwn ? { term_months: 0, purchase_price: 0, credit: { type: "partial" } } : null,
    responses: [],
  };
}

/**
 * A listing from before the amenities list only has yes/no columns. Carry those over with access
 * unanswered, so saving an old listing asks about its pool instead of losing it.
 */
function legacyAmenities(row: Record<string, unknown>): Amenity[] {
  const amenities = normalizeAmenities(row.amenities);
  if (row.pool === true && !amenities.some((a) => a.kind === "pool")) amenities.push({ kind: "pool", access: null });
  if (row.garage === true && !amenities.some((a) => a.kind === "parking")) amenities.push({ kind: "parking", access: null });
  return amenities;
}

/** Reads a listing row (any age) into the editor value. */
export function detailsFromRow(row: Record<string, unknown>): DetailsValue {
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
  return {
    other_details: typeof row.other_details === "string" ? row.other_details : "",
    amenities: legacyAmenities(row),
    currency: typeof row.currency === "string" && /^[A-Z]{3}$/.test(row.currency) ? row.currency : "EUR",
    deposit: n(row.deposit),
    utilities_monthly: n(row.utilities_monthly),
    advance_rent_months: n(row.advance_rent_months),
    advance_includes_first_month: row.advance_includes_first_month !== false,
    upfront_charges: normalizeCharges(row.upfront_charges),
    rental_conditions: typeof row.rental_conditions === "string" ? row.rental_conditions : "",
    rental_conditions_declared: row.rental_conditions_declared === true,
    max_occupants: n(row.max_occupants),
    rent_to_own: normalizeRentToOwn(row.rent_to_own),
    responses: normalizeConfirmations(row.confirmations).filter((c) => c.status !== "open"),
  };
}

export interface GapContext {
  mode: string;
  price_monthly: number | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  size_m2?: number | null;
  furnished?: boolean | null;
  pets_allowed?: boolean | null;
  /** The owner's notes and rules, plus anything else they wrote. */
  free_text?: string;
  /** Questions an AI check asked (kept until answered). */
  extra?: Confirmation[];
}

/**
 * Everything the editor shows: the amenities (with any the owner's text mentioned added), the
 * questions still to answer, and what blocks publishing.
 */
export function evaluate(details: DetailsValue, ctx: GapContext) {
  const { questions, amenities } = findGaps({
    mode: ctx.mode,
    bedrooms: ctx.bedrooms,
    bathrooms: ctx.bathrooms,
    size_m2: ctx.size_m2,
    furnished: ctx.furnished,
    pets_allowed: ctx.pets_allowed,
    price_monthly: ctx.price_monthly,
    amenities: details.amenities,
    max_occupants: details.max_occupants,
    rental_conditions_declared: details.rental_conditions_declared,
    rent_to_own: details.rent_to_own,
    free_text: [ctx.free_text, details.other_details, details.rental_conditions].filter(Boolean).join("\n"),
  });
  // The owner said an amenity their text mentions doesn't exist ("no pool"): drop it and its question.
  const absent = new Set(
    details.responses.filter((r) => r.key.startsWith("amenity_absent:") && r.status === "confirmed").map((r) => r.key.slice(15)),
  );
  for (let i = amenities.length - 1; i >= 0; i--) {
    if (!amenities[i].access && absent.has(amenities[i].kind)) amenities.splice(i, 1);
  }
  for (let i = questions.length - 1; i >= 0; i--) {
    if (questions[i].key.startsWith("amenity_access:") && absent.has(questions[i].key.split(":")[1])) questions.splice(i, 1);
  }
  // Questions the structured form answers (occupancy, rental conditions, amenity access, rent-to-own)
  // are answered there; the list below is for what only the owner's words can settle.
  const formKeys = (k: string) => k === "max_occupants" || k === "rental_conditions" || k === "rent_to_own" || k.startsWith("amenity_access:");
  const confirmations = mergeConfirmations(details.responses, [
    ...questions.filter((q) => !formKeys(q.key)),
    ...(ctx.extra ?? []),
  ]);
  const blockers = publishBlockers({
    mode: ctx.mode,
    amenities,
    max_occupants: details.max_occupants,
    rental_conditions_declared: details.rental_conditions_declared,
    rent_to_own: details.rent_to_own,
    price_monthly: ctx.price_monthly,
    confirmations,
  });
  const formQuestions = questions.filter((q) => formKeys(q.key));
  return { amenities, confirmations, blockers, formQuestions };
}

/**
 * Turns a confirmed answer into the field change it implies, for contradictions whose answer is a
 * plain number or yes/no. Anything else stays as the owner's words on the confirmation.
 */
export function patchFromAnswer(key: string, answer: string): Record<string, number | boolean> | null {
  const numberIn = answer.match(/\d+(?:[.,]\d+)?/);
  const value = numberIn ? Number(numberIn[0].replace(",", ".")) : null;
  if (key === "contradiction:bedrooms" && value !== null) return { bedrooms: Math.round(value) };
  if (key === "contradiction:bathrooms" && value !== null) return { bathrooms: Math.round(value) };
  if (key === "contradiction:size" && value !== null) return { size_m2: Math.round(value) };
  const yes = /^\s*(yes|yeah|y|s[ií]|ja|oui|sim|s[ìi]|tak|da|evet|ja,)/i.test(answer);
  const no = /^\s*(no|nope|n|nein|non|n[ãa]o|nie|ne|hay[ıi]r|nej|ei)\b/i.test(answer);
  if (key === "contradiction:furnished" && (yes || no)) return { furnished: yes };
  if (key === "contradiction:pets" && (yes || no)) return { pets_allowed: yes };
  return null;
}

/** The columns 0015 added, for an insert or update. */
export function detailsColumns(details: DetailsValue, ctx: GapContext, locale: string) {
  const { amenities, confirmations } = evaluate(details, ctx);
  const rental = ctx.mode === "rent" || ctx.mode === "stay" || ctx.mode === "live";
  const breakdown = rental
    ? moveInBreakdown({
        currency: details.currency,
        rent: ctx.price_monthly,
        utilities_monthly: details.utilities_monthly,
        deposit: details.deposit,
        advance_rent_months: details.advance_rent_months,
        advance_includes_first_month: details.advance_includes_first_month,
        upfront_charges: details.upfront_charges,
        option_fee: details.rent_to_own?.option_fee,
      })
    : null;
  return {
    other_details: details.other_details.trim() || null,
    amenities,
    currency: details.currency,
    advance_rent_months: rental ? details.advance_rent_months : null,
    advance_includes_first_month: details.advance_includes_first_month,
    upfront_charges: rental ? details.upfront_charges : [],
    rental_conditions: rental ? details.rental_conditions.trim() || null : null,
    rental_conditions_declared: rental ? details.rental_conditions_declared : false,
    max_occupants: rental ? details.max_occupants : null,
    rent_to_own: ctx.mode === "rent" ? details.rent_to_own : null,
    confirmations,
    source_language: locale,
    // Older clients read these.
    ...legacyFlags(amenities),
    deposit: rental ? details.deposit : null,
    utilities_monthly: rental ? details.utilities_monthly : null,
    total_move_in_cost: breakdown && breakdown.problems.length === 0 ? breakdown.total : null,
  };
}

/** Column names migration 0015 adds to listings: dropped on a retry if the database predates it. */
export const DETAILS_ONLY_COLUMNS = [
  "other_details",
  "amenities",
  "currency",
  "advance_rent_months",
  "advance_includes_first_month",
  "upfront_charges",
  "rental_conditions",
  "rental_conditions_declared",
  "max_occupants",
  "rent_to_own",
  "confirmations",
  "source_language",
  "floor_plan_url",
  "floor_plan_model",
  "floor_plan_model_status",
] as const;

/** True for the error PostgREST returns when a column doesn't exist yet (migration not applied). */
export function isMissingColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  return error?.code === "PGRST204" || error?.code === "42703" || /column .* does not exist|Could not find the '.*' column/i.test(error?.message ?? "");
}

export function withoutDetailsColumns<T extends Record<string, unknown>>(row: T): Partial<T> {
  const copy: Record<string, unknown> = { ...row };
  for (const c of DETAILS_ONLY_COLUMNS) delete copy[c];
  return copy as Partial<T>;
}
