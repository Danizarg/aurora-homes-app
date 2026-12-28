import type { Intent, SearchCriteria } from "../../types/search";
import type { Translate } from "../i18n/core.ts";

export interface Option {
  /** What the button says, in the chosen language. */
  label: string;
  /** What it means to the planner: always English, which the on-device parser understands too. */
  value: string;
}

export interface Question {
  key: string;
  text: string;
  options?: Option[];
}

/**
 * Which single question to ask next, if any. Never asks about something
 * the criteria already answer, never repeats a question, and stops once
 * the user said "just show me everything".
 */
export function nextQuestion(
  intent: Intent | null,
  c: SearchCriteria,
  asked: string[],
  showAll: boolean,
  t: Translate,
  price: (euros: number) => string
): Question | null {
  if (showAll) return null;
  const has = (k: string) => asked.includes(k);
  const q = (key: string, text: string, options?: Option[]): Question | null => (has(key) ? null : { key, text: t(text), options });
  const o = (label: string, value: string): Option => ({ label: t(label), value });
  const upTo = (euros: number, value: string): Option => ({ label: t("filters.upTo", { price: price(euros) }), value });
  const flexible = o("ask.flexible", "just show me everything");

  if (!intent) {
    return q("intent", "ask.intent", [
      o("ask.intent.buy", "I want to buy a property"),
      o("ask.intent.rent", "I want to rent a property"),
      o("ask.intent.stay", "I'm looking for a short stay"),
      o("ask.intent.list", "I want to list my own property"),
    ]);
  }
  if (intent === "list") return null;

  if (!c.target && !has("location")) return q("location", "ask.location", [o("ask.location.anywhere", "anywhere")]);

  if (intent === "rent") {
    if (c.budgetMax == null && c.budgetMin == null)
      return q("budget", "ask.budget.rent", [upTo(1000, "up to €1,000 a month"), upTo(1500, "up to €1,500 a month"), upTo(2500, "up to €2,500 a month"), flexible]);
    if (c.bedroomsMin == null && !c.propertyTypes?.includes("studio"))
      return q("bedrooms", "ask.bedrooms", [
        { label: "1", value: "1 bedroom" }, { label: "2", value: "2 bedrooms" }, { label: "3+", value: "3 bedrooms" },
      ]);
    if (c.pets == null)
      return q("pets", "ask.pets", [o("ask.pets.dog", "yes, I have a dog"), o("ask.pets.cat", "yes, I have a cat"), o("ask.pets.none", "no pets")]);
    if (!c.dateStart)
      return q("movein", "ask.movein", [o("ask.movein.asap", "as soon as possible"), o("ask.movein.nextMonth", "next month"), o("ask.flexible", "flexible dates")]);
    return null;
  }

  if (intent === "buy") {
    if (c.budgetMax == null && c.budgetMin == null)
      return q("budget", "ask.budget.buy", [upTo(300_000, "up to €300k"), upTo(500_000, "up to €500k"), upTo(1_000_000, "up to €1M"), flexible]);
    if (!c.propertyTypes?.length)
      return q("type", "ask.type", [
        o("type.apartment", "an apartment"), o("type.villa", "a villa"), o("type.townhouse", "a townhouse"), o("filters.any", "doesn't matter"),
      ]);
    if (c.bedroomsMin == null)
      return q("bedrooms", "ask.bedrooms", [
        { label: "2", value: "2 bedrooms" }, { label: "3", value: "3 bedrooms" }, { label: "4+", value: "4 bedrooms" },
      ]);
    if (!has("purpose"))
      return q("purpose", "ask.purpose", [
        o("ask.purpose.live", "to live in permanently"), o("ask.purpose.holiday", "a holiday home"), o("ask.purpose.invest", "an investment"),
      ]);
    return null;
  }

  // stay
  if (!c.dateStart) return q("dates", "ask.dates");
  if (c.guests == null)
    return q("guests", "ask.guests", [
      { label: "1", value: "1 guest" }, { label: "2", value: "2 guests" }, { label: "3", value: "3 guests" }, { label: "4+", value: "4 guests" },
    ]);
  if (c.budgetMax == null) return q("budget", "ask.budget.stay", [upTo(1000, "up to €1,000"), upTo(2000, "up to €2,000"), flexible]);
  return null;
}
