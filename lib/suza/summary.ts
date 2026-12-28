import type { SearchResult } from "../../types/search";
import type { Translate } from "../i18n/core";
import type { Format } from "../i18n/useFormat";

/**
 * What Zouza says when a guided search is finished: how many homes, where,
 * the nearest one, and any caveat the list itself shows (widened area, homes
 * that couldn't be checked). Plain sentences, because it is spoken aloud.
 */
export function describeResults(result: SearchResult | null, placeLabel: string | undefined, t: Translate, format: Format): { text: string; empty: boolean } {
  const place = placeLabel?.split(",")[0];
  const unchecked = result?.unchecked ?? 0;
  // The ones at the end couldn't be checked against the surroundings asked for: never counted as found.
  const items = (result?.items ?? []).slice(0, (result?.items.length ?? 0) - unchecked);
  const uncheckedLine = unchecked ? [format.count("say.unchecked", unchecked)] : [];
  if (items.length === 0) {
    return { text: [place ? t("say.noMatchAround", { place }) : t("say.noMatch"), ...uncheckedLine, t("say.whatNext")].join(" "), empty: true };
  }
  const parts = [place ? format.count("say.foundAround", items.length, { place }) : format.count("say.found", items.length)];
  if (result?.widenedKm) parts.push(t("say.widened", { km: format.number(result.widenedKm) }));
  const first = items[0].listing;
  const value = first.mode === "buy" ? first.price_sale : first.price_monthly;
  parts.push(
    value
      ? t(first.mode === "buy" ? "say.first" : "say.firstMonthly", { title: first.title, price: format.price(value, first.currency) })
      : t("say.firstNoPrice", { title: first.title })
  );
  return { text: [...parts, ...uncheckedLine, t("say.tapHome")].join(" "), empty: false };
}

/** Waits for the search the last actions triggered to settle (debounce + fetch), up to a limit. */
export async function waitForSearch(isSearching: () => boolean, maxMs = 10_000): Promise<void> {
  await new Promise((r) => setTimeout(r, 900));
  const start = Date.now();
  while (isSearching() && Date.now() - start < maxMs) {
    await new Promise((r) => setTimeout(r, 150));
  }
}
