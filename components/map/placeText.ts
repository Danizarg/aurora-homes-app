import type { NearbyPlace, PlaceCategory } from "../../lib/geo/places";
import type { Translate } from "../../lib/i18n/native";
import { formatDistance } from "../../lib/geo/nearby";
import type { Format } from "../../lib/i18n/useFormat";

/** How a distance on a listing was measured. "route" only for one that a routing service really worked out. */
export type DistanceKind = "straight" | "route";

export const categoryName = (t: Translate, category: PlaceCategory) => t(`place.${category}`);

/** "350 m, straight-line", or "about 350 m, straight-line" when the home's own position is only approximate. */
export function distanceText(t: Translate, locale: string, place: Pick<NearbyPlace, "km">, approximate: boolean, kind: DistanceKind = "straight"): string {
  return t(`distance.${kind}${approximate ? ".about" : ""}`, { d: formatDistance(place.km, locale) });
}

/** A place's own name, or what kind of place it is when the map has no name for it. */
export const placeName = (t: Translate, place: Pick<NearbyPlace, "name" | "category">) => place.name || t(`place.one.${place.category}`);

export function timeText(t: Translate, format: Format, minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return t("time.minutes", { m: format.number(m) });
  return m === 0 ? t("time.hours", { h: format.number(h) }) : t("time.hoursMinutes", { h: format.number(h), m: format.number(m) });
}
