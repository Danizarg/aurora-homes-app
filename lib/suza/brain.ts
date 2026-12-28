import type { Intent, RentalDuration, SearchCriteria, SearchTarget } from "../../types/search";
import { ensureAiConsent } from "../ai/consent";
import type { SuzaAction, SuzaPlan } from "./actions";
import { validateActions } from "./actions";
import { maybePlace, readsAsEnglish } from "./language";
import { parseUtterance, type Note, type ParsedUtterance } from "./parse";
import { nextQuestion, type Question } from "./questions";
import { geocode } from "../geo/geocode";
import { parseDateRange } from "./dates";
import { suzaEndpointReady, suzaUrl } from "./api";
import { getLocale, t } from "../i18n/native";
import { currentFormat } from "../i18n/useFormat";

/**
 * Turns a user message into words plus typed actions.
 *
 * Two planners share one contract:
 *  - local: the deterministic parser + question policy below, always
 *    available, no keys. It understands English; in other languages it only
 *    knows her own answer buttons and place names, and says so.
 *  - remote: POST zouza.ai/api/suza/plan (the server holds the model key),
 *    returning the same { reply, actions, question } shape. Its actions are
 *    validated before use, and any failure falls back to local.
 */
export interface BrainContext {
  intent: Intent | null;
  criteria: SearchCriteria;
  asked: string[];
  showAll: boolean;
  userLocationLabel: string | null;
  resultCount: number | null;
  /** The listing currently selected on the map, if any. */
  selectedListingId: string | null;
  /** First few result ids, so "open the first one" can resolve. */
  resultIds: string[];
}

// The server planner (zouza.ai/api/suza/plan) is used whenever the server reports it is
// configured; EXPO_PUBLIC_SUZA_REMOTE_PLANNER=false forces the on-device parser.
const REMOTE_DISABLED = process.env.EXPO_PUBLIC_SUZA_REMOTE_PLANNER === "false";

/** `tapped`: the message is one of her own answer buttons, which carry English commands. */
export async function planTurn(message: string, ctx: BrainContext, tapped = false): Promise<SuzaPlan> {
  if (!REMOTE_DISABLED && (await suzaEndpointReady("/api/suza/plan")) && (await ensureAiConsent())) {
    const remote = await planRemotely(message, ctx);
    if (remote) return remote;
  }
  return planLocally(message, ctx, tapped);
}

async function planRemotely(message: string, ctx: BrainContext): Promise<SuzaPlan | null> {
  const url = suzaUrl("/api/suza/plan");
  if (!url) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      // `language`: what she should answer in. A server that doesn't know the field ignores it.
      body: JSON.stringify({ message, language: getLocale(), context: ctx }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as Partial<SuzaPlan>;
    if (typeof json.reply !== "string") return null;
    return { reply: json.reply, actions: validateActions(json.actions), question: json.question };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ------------------------------------------------------------------ local

const placeOf = (target: SearchTarget) => target.label.split(",")[0];
/** A list in the language's own way: "a, b and c". */
const listOf = (parts: string[]) => parts.join(", ");

/** What she is looking for, as a plain list: it reads naturally in every language, where one built sentence would not. */
function describe(c: SearchCriteria, intent: Intent | null): string {
  const format = currentFormat();
  const money = (kind: "upTo" | "from", value: number) => t(`say.${kind}${intent === "buy" ? "" : "Monthly"}`, { price: format.price(value) });
  const parts = [c.propertyTypes?.length ? c.propertyTypes.map((type) => t(`type.${type}`)).join(" / ") : t("say.homes")];
  if (c.bedroomsMin) parts.push(format.count("count.bedrooms", c.bedroomsMin));
  if (c.pets) parts.push(t("say.with.pets"));
  if (c.pool) parts.push(t("say.with.pool"));
  if (c.seaView) parts.push(t("say.with.seaView"));
  if (c.garage) parts.push(t("say.with.parking"));
  if (c.furnished) parts.push(t("say.with.furnished"));
  for (const d of c.distance ?? []) parts.push(d.to === "place" && !d.label ? t("say.near.center") : t(`say.near.${d.to}`, { place: d.label ?? "" }));
  if (c.target) parts.push(t("say.in", { place: placeOf(c.target) }));
  if (c.budgetMax) parts.push(money("upTo", c.budgetMax));
  else if (c.budgetMin) parts.push(money("from", c.budgetMin));
  return listOf(parts);
}

const ask = (intent: Intent | null, criteria: SearchCriteria, asked: string[], showAll: boolean): Question | undefined =>
  nextQuestion(intent, criteria, asked, showAll, t, currentFormat().price) ?? undefined;

function listingReply(parsed: ParsedUtterance): SuzaPlan {
  const purpose = parsed.listing?.purpose ?? "rent_out";
  const duration = parsed.listing?.duration;
  if (purpose === "rent_out" && !duration) {
    return {
      reply: t("say.listing.start"),
      actions: [{ type: "setIntent", intent: "list" }],
      question: {
        key: "rentalCategory",
        text: t("ask.rental"),
        options: [
          { label: t("ask.rental.short"), value: "rent it out short-term" },
          { label: t("ask.rental.seasonal"), value: "rent it out seasonally" },
          { label: t("ask.rental.long"), value: "rent it out long-term" },
        ],
      },
    };
  }
  return {
    reply: t(purpose === "sell" ? "say.listing.sell" : "say.listing.rent"),
    actions: [{ type: "setIntent", intent: "list" }, { type: "openUpload", purpose, duration }],
  };
}

const SETTLEMENTS = new Set(["city", "town", "village", "district", "suburb", "locality", "neighbourhood", "county", "state", "region", "country", "place"]);
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/**
 * Offline, and not in English: the parser would only misread it. A place name is still a place
 * name, though; it counts when the map knows a town of exactly that name.
 */
async function planUnread(message: string, ctx: BrainContext): Promise<SuzaPlan> {
  const found = maybePlace(message) ? await geocode(message) : null;
  const target = found && (found.source === "local" || SETTLEMENTS.has(found.kind)) && plain(placeOf(found)) === plain(message.split(",")[0]) ? found : null;
  const criteria = target ? { ...ctx.criteria, target } : ctx.criteria;
  return {
    reply: target ? t("say.searching", { what: describe(criteria, ctx.intent) }) : t("say.offline"),
    actions: target ? [{ type: "setTarget", target }, { type: "moveMap", bounds: target.bounds }] : [],
    question: ask(ctx.intent, criteria, ctx.asked, ctx.showAll),
  };
}

/** One spoken answer, for screens that ask their own questions (the intro). Empty when it can't be made out. */
export async function understand(heard: string, intent: Intent | null): Promise<{ intent?: Intent; purpose?: "sell" | "rent_out"; duration?: RentalDuration; target?: SearchTarget }> {
  const context: BrainContext = {
    intent, criteria: { currency: "EUR" }, asked: [], showAll: false, userLocationLabel: null, resultCount: null, selectedListingId: null, resultIds: [],
  };
  if (REMOTE_DISABLED || !(await suzaEndpointReady("/api/suza/plan")) || !(await ensureAiConsent())) return {};
  const plan = await planRemotely(heard, context);
  const out: Awaited<ReturnType<typeof understand>> = {};
  for (const a of plan?.actions ?? []) {
    if (a.type === "setIntent") out.intent = a.intent;
    if (a.type === "setTarget") out.target = a.target;
    if (a.type === "openUpload") Object.assign(out, { intent: "list", purpose: a.purpose, duration: a.duration });
  }
  return out;
}

export async function planLocally(message: string, ctx: BrainContext, tapped = false): Promise<SuzaPlan> {
  if (!readsAsEnglish(message, getLocale(), tapped)) return planUnread(message, ctx);
  const parsed = parseUtterance(message);
  const actions: SuzaAction[] = [];
  const notes: Note[] = [...parsed.notes];
  let intent = ctx.intent;

  // Owners go straight to the existing builder.
  if (parsed.intent === "list" || (intent === "list" && parsed.listing)) return listingReply(parsed);
  if (intent === "list" && /^(short|seasonal|long)/i.test(message)) return listingReply({ ...parsed, listing: { purpose: "rent_out", duration: /short/i.test(message) ? "short" : /season/i.test(message) ? "seasonal" : "long" } });

  if (parsed.intent && parsed.intent !== intent) {
    intent = parsed.intent;
    actions.push({ type: "setIntent", intent });
  }

  // "Just show me everything" drops the filters (keeping place and intent) and ends the questions.
  if (parsed.showAll && !parsed.clearFilters) parsed.clearFilters = true;
  if (parsed.clearFilters) actions.push({ type: "clearFilters" });
  if (parsed.showAll) actions.push({ type: "showAll" });
  if (parsed.showSaved) actions.push({ type: "showSaved" });
  if (parsed.saveSearch) actions.push({ type: "saveSearch" });
  if (parsed.viewMode) actions.push({ type: "setViewMode", mode: parsed.viewMode });
  if (parsed.zoom) actions.push({ type: "zoom", factor: parsed.zoom === "in" ? 0.5 : 2 });

  // Dates ("3 to 8 November", "next month", "asap")
  const dates = parseDateRange(message);
  const patch: Partial<SearchCriteria> = { ...parsed.patch, ...(dates ?? {}) };

  // Location → real geocoding. Never guess coordinates.
  let target: SearchTarget | undefined;
  let locationFailed: string | undefined;
  if (parsed.flexibleLocation) {
    actions.push({ type: "clearTarget" });
  } else if (parsed.locationQuery) {
    target = (await geocode(parsed.locationQuery)) ?? undefined;
    if (target) actions.push({ type: "setTarget", target }, { type: "moveMap", bounds: target.bounds });
    else locationFailed = parsed.locationQuery;
  }
  if (parsed.anchoredDistance) {
    const anchor = await geocode(parsed.anchoredDistance.query);
    if (anchor) {
      patch.distance = [...(patch.distance ?? []), { to: "place", maxKm: parsed.anchoredDistance.maxKm, point: anchor.point, label: anchor.label.split(",")[0] }];
      if (!target) actions.push({ type: "moveMap", point: anchor.point, halfSizeKm: Math.max(parsed.anchoredDistance.maxKm * 1.3, 2) });
      if (parsed.anchoredDistance.note) notes.push(parsed.anchoredDistance.note);
    } else notes.push({ key: "unplaced", params: { place: parsed.anchoredDistance.query } });
  }
  if (Object.keys(patch).length) actions.push({ type: "setFilters", patch });

  // Resolve "open the first one"
  if (parsed.openFirst) {
    const id = ctx.selectedListingId ?? ctx.resultIds[0];
    if (id) actions.push({ type: "openListing", id });
  }

  // ---- compose the reply
  const merged: SearchCriteria = parsed.clearFilters
    ? { currency: "EUR", intent: ctx.criteria.intent, target: target ?? ctx.criteria.target, ...patch }
    : { ...ctx.criteria, ...patch, target: parsed.flexibleLocation ? undefined : target ?? ctx.criteria.target };
  const changedSomething = Object.keys(patch).length > 0 || !!target || parsed.clearFilters || parsed.flexibleLocation;

  let reply: string;
  if (parsed.showSaved) reply = t("say.saved");
  else if (parsed.saveSearch) reply = t("say.searchSaved");
  else if (parsed.openFirst) reply = t("say.opening");
  else if (locationFailed) reply = t("say.notFound", { place: locationFailed });
  else if (parsed.showAll) reply = merged.target ? t("say.showAllAround", { place: placeOf(merged.target) }) : t("say.showAll");
  else if (parsed.clearFilters) reply = t("say.cleared");
  else if (changedSomething && intent && intent !== "list") {
    reply = t("say.searching", { what: describe(merged, intent) });
  } else if (parsed.intent) {
    reply = t(intent === "buy" ? "say.buying" : intent === "stay" ? "say.staying" : "say.renting");
  } else if (parsed.yesNo === false && ctx.asked.length) {
    reply = t("say.noProblem");
    if (ctx.asked[ctx.asked.length - 1] === "pets") actions.push({ type: "setFilters", patch: { pets: false } });
  } else reply = t("say.help");

  if (notes.length) reply += ` ${t("say.notes", { what: listOf(notes.map((n) => t(`say.note.${n.key}`, n.params))) })}`;

  // One follow-up question, only if we're not about to leave the map.
  const showAll = ctx.showAll || !!parsed.showAll;
  const question = parsed.openFirst || parsed.showSaved ? undefined : ask(intent, merged, ctx.asked, showAll);

  return { reply, actions, question };
}
