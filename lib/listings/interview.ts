// Zouza asking an owner, one question at a time, for what the listing still lacks: who may use each
// amenity, how many people may live there, what is due at move-in, rent-to-own terms, and anything
// contradictory. Drives the voice-guided wizard; the form on screen fills in as the answers come.
//
// Pure (Node-testable). It never fills a gap itself: an unclear answer is asked again, "I don't
// know" leaves the question open, and an open question keeps the listing from being published.
import { formatMoney, isRentalMode, moveInBreakdown, type Amenity, type Confirmation } from "./details.ts";
import { evaluate, patchFromAnswer, type DetailsValue, type GapContext } from "./draft.ts";
import { dismissAmenity, respond } from "./edit.ts";
import { heardAbsent, heardAccess, heardCharge, heardFee, heardNumber, heardSkip, heardYesNo } from "./spokenDetails.ts";
import { inEnglish } from "./spokenWords.ts";

export interface Line {
  key: string;
  params?: Record<string, string | number>;
}

/** A question about to be asked. `id` changes whenever a different answer is wanted. */
export interface Question extends Line {
  id: string;
  /** A question already worded for the owner (from an AI check); said as it is. */
  text?: string;
}

/** An answer read back to the owner, not saved until they say yes. */
interface Pending {
  id: string;
  line: Line;
  details: DetailsValue;
  facts?: Record<string, number | boolean>;
}

export interface Interview {
  /** Questions answered with "no" or skipped, which the details themselves can't show. */
  done: string[];
  pending: Pending | null;
}

export const newInterview = (): Interview => ({ done: [], pending: null });

export interface Answered {
  interview: Interview;
  details: DetailsValue;
  /** Listing facts the answer corrected (bedrooms, size, furnished...). */
  facts?: Record<string, number | boolean>;
  /** Said before the next question. */
  reply?: Line;
  /** False: nothing changed, ask the same thing again. */
  understood: boolean;
}

const amenityId = (a: Amenity, i: number) => `amenity_access:${a.kind}:${a.label ?? ""}:${i}`;

function moveIn(details: DetailsValue, ctx: GapContext) {
  return moveInBreakdown({
    currency: details.currency,
    rent: ctx.price_monthly,
    utilities_monthly: details.utilities_monthly,
    deposit: details.deposit,
    advance_rent_months: details.advance_rent_months,
    advance_includes_first_month: details.advance_includes_first_month,
    upfront_charges: details.upfront_charges,
    option_fee: details.rent_to_own?.option_fee,
  });
}

/** Everything still to ask, in order. */
function remaining(details: DetailsValue, ctx: GapContext, done: string[]): Question[] {
  const { amenities, confirmations } = evaluate(details, ctx);
  const out: Question[] = [];
  amenities.forEach((a, i) => {
    if (!a.access) out.push({ id: amenityId(a, i), key: `confirm.amenityAccess.${a.kind}`, params: { name: a.label ?? "" } });
  });

  const rto = ctx.mode === "rent" ? details.rent_to_own : null;
  if (rto) {
    if (!(rto.term_months > 0)) out.push({ id: "rto_term", key: "voice.rto.term" });
    if (!(rto.purchase_price > 0)) out.push({ id: "rto_price", key: "voice.rto.price" });
    if (rto.credit.type !== "full" && rto.credit.percent === undefined && rto.credit.monthly_amount === undefined) out.push({ id: "rto_credit", key: "voice.rto.credit" });
    if (rto.option_fee === undefined) out.push({ id: "rto_fee", key: "voice.rto.optionFee" });
    else if (rto.option_fee > 0 && rto.option_fee_credited === undefined) out.push({ id: "rto_fee_credited", key: "voice.rto.optionFeeCredited" });
  }

  if (isRentalMode(ctx.mode)) {
    if (!details.max_occupants) out.push({ id: "max_occupants", key: "confirm.maxOccupants" });
    if (!details.rental_conditions_declared) {
      if (details.deposit === null) out.push({ id: "deposit", key: "voice.deposit" });
      if (details.advance_rent_months === null) out.push({ id: "advance", key: "voice.advance" });
      else if (details.advance_rent_months > 0) out.push({ id: "advance_first", key: "voice.advanceFirst", params: { months: details.advance_rent_months } });
      out.push({ id: `charges:${details.upfront_charges.length}`, key: details.upfront_charges.length ? "voice.chargesMore" : "voice.charges" });
      const total = moveIn(details, ctx);
      // The read-back is only honest when nothing before it was left open.
      if (total.problems.length === 0 && details.deposit !== null && details.advance_rent_months !== null) {
        out.push({ id: `declare:${total.total}`, key: "voice.declare", params: { total: String(total.total) } });
      }
    }
  }

  for (const c of confirmations) {
    if (c.status !== "confirmed" && !c.key.startsWith("amenity_absent:")) out.push({ id: `ask:${c.key}`, key: c.message, params: c.params, text: c.question });
  }
  return out.filter((q) => !done.includes(q.id));
}

/** The next thing to ask, or null when there is nothing left (or the rest was skipped). */
export function nextQuestion(interview: Interview, details: DetailsValue, ctx: GapContext, locale = "en"): Question | null {
  if (interview.pending) return { ...interview.pending.line, id: `check:${interview.pending.id}` };
  const q = remaining(details, ctx, interview.done)[0] ?? null;
  if (q?.id.startsWith("declare:")) return { ...q, params: { total: formatMoney(moveIn(details, ctx).total, details.currency, locale) } };
  return q;
}

export function answerQuestion(interview: Interview, question: Question, heard: string, details: DetailsValue, ctx: GapContext, locale = "en"): Answered {
  // The rules read this; what is written down stays in the owner's own words.
  const said = inEnglish(heard, locale);
  const again: Answered = { interview, details, understood: false };
  const skip = (reply?: Line): Answered => ({ interview: { ...interview, done: [...interview.done, question.id] }, details, reply, understood: true });
  const save = (patch: Partial<DetailsValue>, reply?: Line, done?: string): Answered => ({
    interview: done ? { ...interview, done: [...interview.done, done] } : interview,
    details: { ...details, ...patch },
    reply,
    understood: true,
  });
  const check = (line: Line, next: DetailsValue, facts?: Record<string, number | boolean>): Answered => ({
    interview: { ...interview, pending: { id: question.id, line, details: next, facts } },
    details,
    understood: true,
  });
  const money = (n: number) => formatMoney(n, details.currency, locale);
  const { id } = question;

  if (interview.pending) {
    const yes = heardYesNo(said);
    if (yes === null) return again;
    const { pending } = interview;
    if (!yes) return { interview: { ...interview, pending: null }, details, understood: true };
    return { interview: { ...interview, pending: null }, details: pending.details, facts: pending.facts, reply: { key: "voice.noted" }, understood: true };
  }

  if (!heard.trim()) return again;
  if (heardSkip(said)) return skip({ key: "voice.leftOpen" });

  if (id.startsWith("amenity_access:")) {
    const { amenities } = evaluate(details, ctx);
    const at = amenities.findIndex((a, i) => amenityId(a, i) === id);
    if (at < 0) return again;
    if (heardAbsent(said)) return check({ key: "voice.check.absent" }, dismissAmenity({ ...details, amenities }, amenities[at]));
    const access = heardAccess(said);
    const withAccess = (a: Partial<Amenity>) => amenities.map((x, i) => (i === at ? { ...x, ...a } : x));
    if (access) {
      const fee = heardFee(said);
      return save({ amenities: withAccess({ access, ...(fee ? { fee } : {}) }) }, { key: `voice.access.${access}` });
    }
    // None of the usual answers, but a description: their words, once they agree with them.
    if (heard.trim().split(/\s+/).length < 4) return again;
    return check({ key: "voice.check.words", params: { answer: heard.trim() } }, { ...details, amenities: withAccess({ access: "other", access_note: heard.trim().slice(0, 600) }) });
  }

  if (id === "max_occupants") {
    const n = heardNumber(said);
    if (n === null || !Number.isInteger(n) || n < 1 || n > 50) return again;
    // A legal and insurance limit, and "fifteen" sounds like "fifty": always read back.
    return check({ key: "voice.check.occupants", params: { n } }, { ...details, max_occupants: n });
  }

  if (id === "deposit") {
    const n = heardNumber(said);
    if (n !== null && n > 0) {
      // "Two months" is a deposit of two rents, not two euros; a bare "two" could be either.
      const inRents = n <= 12;
      if (inRents && !(ctx.price_monthly && /\b(months?|monate?n?|mieten?|monatsmieten?|mes|meses|mensualidad(es)?)\b/i.test(said))) return again;
      const deposit = inRents ? n * ctx.price_monthly! : n;
      return save({ deposit }, { key: "voice.depositSet", params: { amount: money(deposit) } });
    }
    return n === 0 || heardYesNo(said) === false ? save({ deposit: 0 }, { key: "voice.noDeposit" }) : again;
  }

  if (id === "advance") {
    const n = heardNumber(said);
    if (n !== null && n > 0) return Number.isInteger(n) && n <= 24 ? save({ advance_rent_months: n }) : again;
    return n === 0 || heardYesNo(said) === false ? save({ advance_rent_months: 0 }) : again;
  }
  if (id === "advance_first") {
    const yes = heardYesNo(said);
    return yes === null ? again : save({ advance_includes_first_month: yes }, undefined, id);
  }

  if (id.startsWith("charges:")) {
    const charge = heardCharge(heard);
    if (charge) return save({ upfront_charges: [...details.upfront_charges, charge] }, { key: "voice.chargeSet", params: { label: charge.label, amount: money(charge.amount) } });
    return !/\d/.test(said) && heardYesNo(said) === false ? skip() : again;
  }

  if (id.startsWith("declare:")) {
    const yes = heardYesNo(said);
    if (yes === null) return again;
    if (yes) return save({ rental_conditions_declared: true }, { key: "voice.noted" });
    return skip({ key: "voice.fixOnScreen" });
  }

  const rto = details.rent_to_own;
  if (rto && id.startsWith("rto_")) {
    const n = heardNumber(said);
    const terms = (patch: Partial<typeof rto>) => save({ rent_to_own: { ...rto, ...patch } }, { key: "voice.noted" });
    if (id === "rto_term") {
      if (n === null || n <= 0) return again;
      const months = /\b(years?|jahre?n?|años?)(?!\p{L})/iu.test(said) ? n * 12 : n;
      return Number.isInteger(months) && months <= 240 ? terms({ term_months: months }) : again;
    }
    if (id === "rto_price") return n !== null && n > 0 ? terms({ purchase_price: n }) : again;
    if (id === "rto_credit") {
      if (n !== null && /%|percent|per cent|prozent|por ?ciento/i.test(said)) return n >= 0 && n <= 100 ? terms({ credit: { type: "partial", percent: n } }) : again;
      if (n !== null) return terms({ credit: { type: "partial", monthly_amount: n } });
      return /(?<!\p{L})(all|full|everything|whole|alles|die ganze|gesamte|volle?|toda?|todo|completa?)(?!\p{L})/iu.test(said) && !/\bnot\b|\bnicht\b/i.test(said) ? terms({ credit: { type: "full" } }) : again;
    }
    if (id === "rto_fee") {
      if (n !== null && n > 0) return terms({ option_fee: n, option_fee_credited: undefined });
      return n === 0 || heardYesNo(said) === false ? terms({ option_fee: 0 }) : again;
    }
    const yes = heardYesNo(said);
    return yes === null ? again : terms({ option_fee_credited: yes });
  }

  if (id.startsWith("ask:")) {
    const c = evaluate(details, ctx).confirmations.find((x) => `ask:${x.key}` === id);
    if (!c) return again;
    // "Three" settles a number as well as "3" does.
    const counted = /^contradiction:(bedrooms|bathrooms|size)$/.test(c.key) && !/\d/.test(said) ? heardNumber(said) : null;
    const confirmed: Confirmation = { ...c, answer: counted !== null ? String(counted) : heard.trim().slice(0, 1000), status: "confirmed" };
    const facts = patchFromAnswer(c.key, confirmed.answer!);
    // A contradiction is settled by a number or a yes/no; other words don't settle it.
    if (c.key.startsWith("contradiction:") && !facts) return again;
    return check({ key: "voice.check.words", params: { answer: confirmed.answer! } }, respond(details, confirmed), facts ?? undefined);
  }
  return again;
}
