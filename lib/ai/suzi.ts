// Suzi, the real model, reached through zouza.ai — the app never holds a
// provider key. Every call here degrades to the deterministic layer in
// `./service.ts` on any failure (offline, timeout, rate limit, server
// error), which is the same contract the website keeps.
//
// EXPO_PUBLIC_APP_URL points at the website; it defaults to production so a
// TestFlight build works with no .env at all.
import { ensureAiConsent } from "./consent";
import type { AiGeneratedContent, FaqItem, Listing } from "../../types";
import { isLocale } from "../i18n/core";
import { getLocale } from "../i18n/native";
import { normalizeConfirmations, type Confirmation } from "../listings/details";
import { answerAgentQuestion, generateListingContent as generateLocally, type ListingDraftInput } from "./service";

const APP_URL = (process.env.EXPO_PUBLIC_APP_URL || "https://www.zouza.ai").replace(/\/$/, "");
const TIMEOUT_MS = 30_000;

export interface SuziTurn {
  role: "user" | "assistant";
  content: string;
}

async function post<T>(path: string, body: unknown, timeoutMs = TIMEOUT_MS): Promise<T | null> {
  if (!(await ensureAiConsent())) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${APP_URL}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The subset of a listing Suzi is told about. Mirrors the web's listing context. */
function listingPayload(listing: Listing) {
  return {
    title: listing.title,
    description: listing.description,
    mode: listing.mode === "buy" ? "buy" : "rent",
    city: listing.city,
    country: listing.country,
    address_area: listing.address_area,
    property_type: listing.property_type,
    bedrooms: listing.bedrooms,
    bathrooms: listing.bathrooms,
    size_m2: listing.size_m2,
    price_monthly: listing.price_monthly ?? null,
    price_sale: listing.price_sale ?? null,
    utilities_monthly: listing.utilities_monthly ?? null,
    deposit: listing.deposit ?? null,
    available_from: listing.available_from ?? null,
    minimum_stay: listing.minimum_stay ?? null,
    pets_allowed: listing.pets_allowed,
    pool: listing.pool,
    sea_view: listing.sea_view,
    garage: listing.garage,
    furnished: listing.furnished,
    verified_owner: listing.verified_owner,
    verified_property: listing.verified_property,
    verified_authorization: listing.verified_authorization ?? false,
    faq: listing.faq,
    // What the owner stated in the details step.
    other_details: listing.other_details ?? null,
    amenities: listing.amenities ?? [],
    currency: listing.currency ?? "EUR",
    advance_rent_months: listing.advance_rent_months ?? null,
    advance_includes_first_month: listing.advance_includes_first_month ?? true,
    upfront_charges: listing.upfront_charges ?? [],
    rental_conditions: listing.rental_conditions ?? null,
    rental_conditions_declared: listing.rental_conditions_declared ?? false,
    max_occupants: listing.max_occupants ?? null,
    rent_to_own: listing.rent_to_own ?? null,
  };
}

export interface AskSuziResult {
  text: string;
  source: "model" | "fallback";
}

/**
 * Ask Suzi about a property. Falls back to the FAQ matcher when the
 * website can't be reached or declines the call.
 */
export async function askSuzi(
  question: string,
  listing: Listing,
  history: SuziTurn[] = [],
): Promise<AskSuziResult> {
  const trimmed = question.trim();
  if (!trimmed) return { text: "", source: "fallback" };

  const reply = await post<{ text?: string; source?: string }>("/api/suzi/ask", {
    message: trimmed,
    route: `/property/${listing.id}`,
    history: history.slice(-10),
    listing: listingPayload(listing),
  });

  if (reply?.text && reply.source === "model") return { text: reply.text, source: "model" };
  return { text: answerAgentQuestion(trimmed, listing.faq as FaqItem[]), source: "fallback" };
}

/** The web's `GeneratedListingContent` shape, as `/api/suzi/generate` returns it. */
interface GeneratedFromWeb {
  title: string;
  summary: string;
  description: string;
  featureBullets: string[];
  lifestyleParagraph: string;
  locationParagraph: string;
  idealProfile: string;
  priceExplanation: string;
  ownerRulesSummary: string;
  faq: FaqItem[];
  agentKnowledgeBase: string[];
  language?: string;
}

/** The draft as the server reads it, with the language to write in. */
function serverDraft({ parkingAccess: _parking, currency: _currency, ...draft }: ListingDraftInput) {
  return { ...draft, language: getLocale() };
}

/**
 * A second look at the owner's answers: what a tenant or buyer would still have to ask. Questions
 * only, never answers, and none when AI is off or the server can't be reached.
 */
export async function checkListing(input: ListingDraftInput): Promise<Confirmation[]> {
  const reply = await post<{ questions?: unknown }>("/api/suzi/check", { draft: serverDraft(input), language: getLocale() }, 25_000);
  return normalizeConfirmations(reply?.questions)
    .filter((q) => q.question && q.key.startsWith("ai:"))
    .map(({ answer: _answer, ...q }) => ({ ...q, status: "open" }));
}

/**
 * Generate the written listing with the real model, falling back to the
 * local template.
 */
export async function generateListing(input: ListingDraftInput): Promise<AiGeneratedContent> {
  const local = await generateLocally(input);
  // Capped at 20 s: past that the on-phone version is used, so nobody waits on a slow model.
  const written = await post<GeneratedFromWeb>("/api/suzi/generate", { draft: serverDraft(input) }, 20_000);
  if (!written?.title) return local;

  return {
    ...local,
    title: written.title.trim() || local.title,
    short_summary: written.summary || local.short_summary,
    long_description: written.description || local.long_description,
    feature_bullets: written.featureBullets?.length ? written.featureBullets : local.feature_bullets,
    lifestyle_paragraph: written.lifestyleParagraph || local.lifestyle_paragraph,
    location_paragraph: written.locationParagraph || local.location_paragraph,
    ideal_profile: written.idealProfile || local.ideal_profile,
    price_explanation: written.priceExplanation || local.price_explanation,
    faq: written.faq?.length ? written.faq : local.faq,
    // What it was actually written in; the server falls back to English.
    language: isLocale(written.language) ? written.language : "en",
    agent_knowledge_base: written.agentKnowledgeBase?.length ? written.agentKnowledgeBase : local.agent_knowledge_base,
  };
}
