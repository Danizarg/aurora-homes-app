/**
 * What is around a home: categories, straight-line distance and matching a home against several
 * "must be nearby" criteria. Pure, no imports: runs on the server, in the browser and in checks.
 *
 * Distances here are always straight-line, and the UI says so. A place that could not be looked up
 * is "unknown", which is never the same as "none nearby".
 *
 * Identical copy of the website's lib/geo/nearby.ts, so both match homes the same way.
 */
export interface GeoPoint {
  lat: number;
  lng: number;
}

export const NEARBY_CATEGORIES = ["school", "supermarket", "park", "transit", "healthcare", "food", "beach"] as const;
export type NearbyCategory = (typeof NEARBY_CATEGORIES)[number];

export interface NearbyPlace {
  id: string;
  /** Full name from OpenStreetMap, or "" when the place has none (the UI shows its category). */
  name: string;
  category: NearbyCategory;
  km: number;
  point: GeoPoint;
}

export interface NearbyCriterion {
  category: NearbyCategory;
  maxKm: number;
}

/** Places per category, null for a category that could not be looked up. */
export type PlacesByCategory = Partial<Record<NearbyCategory, NearbyPlace[] | null>>;

export interface CriterionResult extends NearbyCriterion {
  /** true / false when checked, null when it could not be checked. */
  met: boolean | null;
  nearest: NearbyPlace | null;
}

export const DISTANCE_CHOICES_KM = [0.3, 0.5, 1, 2, 3, 5];
/** How far out places are looked up. Criteria can't ask for more than this. */
export const LOOKUP_RADIUS_KM = 5;

export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function formatDistance(km: number, locale = "en"): string {
  if (km < 1) return `${new Intl.NumberFormat(locale).format(Math.max(10, Math.round((km * 1000) / 10) * 10))} m`;
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: km < 10 ? 1 : 0 }).format(km)} km`;
}

export function evaluateCriteria(places: PlacesByCategory | null | undefined, criteria: NearbyCriterion[]): CriterionResult[] {
  return criteria.map((c) => {
    const list = places?.[c.category];
    if (!list) return { ...c, met: null, nearest: null };
    const nearest = list.reduce<NearbyPlace | null>((best, p) => (!best || p.km < best.km ? p : best), null);
    return { ...c, met: nearest !== null && nearest.km <= c.maxKm, nearest };
  });
}

/** Every criterion has to be met. One that failed rules the home out; one unknown leaves it open. */
export function overall(results: CriterionResult[]): "match" | "no" | "unknown" {
  if (results.some((r) => r.met === false)) return "no";
  return results.some((r) => r.met === null) ? "unknown" : "match";
}

/* ------------------------------------------------------------------ */
/* Marker clustering                                                    */
/* ------------------------------------------------------------------ */

export interface PixelPoint {
  id: string;
  x: number;
  y: number;
}

/**
 * Groups markers whose price labels would cover each other at the current zoom. A label is wide
 * and low, so the box is wider than it is tall. Greedy and stable: the same input groups the same.
 */
export function clusterByPixels(points: PixelPoint[], width = 76, height = 44): { ids: string[]; x: number; y: number }[] {
  const out: { ids: string[]; x: number; y: number }[] = [];
  for (const p of points) {
    const near = out.find((c) => Math.abs(c.x - p.x) < width && Math.abs(c.y - p.y) < height);
    if (near) near.ids.push(p.id);
    else out.push({ ids: [p.id], x: p.x, y: p.y });
  }
  return out;
}
