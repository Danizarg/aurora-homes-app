import type { DistanceConstraint, GeoPoint, ProximityKind } from "../../types/search";
import { nearestAirport } from "./airports";
import { distanceKm } from "./distance";
import { LOOKUP_RADIUS_KM, type NearbyCategory, type PlacesByCategory } from "./nearby";

/**
 * Distances from a listing to the things people ask for in a filter or a sentence ("near a
 * school"). Amenities come from the shared places lookup (around.ts), the airport from the
 * bundled table. All straight-line, in km.
 *
 * The coast is measured to the nearest mapped beach. Nothing here knows gyms; asking for one
 * gives "unknown", which callers must never treat as "far" or "near".
 */
const categoryFor: Partial<Record<ProximityKind, NearbyCategory>> = {
  school: "school",
  supermarket: "supermarket",
  restaurants: "food",
  transport: "transit",
  hospital: "healthcare",
  beach: "beach",
  sea: "beach",
};

/** The place categories these constraints need looked up. */
export function categoriesFor(constraints: DistanceConstraint[]): NearbyCategory[] {
  return [...new Set(constraints.flatMap((c) => categoryFor[c.to] ?? []))];
}

export interface Measured {
  /** Straight-line km to the nearest one; null when unknown. */
  km: number | null;
  /** Within the limit; null when it can't be told. */
  met: boolean | null;
}

export function measure(home: GeoPoint, constraint: DistanceConstraint, places: PlacesByCategory | undefined, target?: GeoPoint): Measured {
  const within = (km: number): Measured => ({ km, met: km <= constraint.maxKm });
  if (constraint.to === "airport") return within(nearestAirport(home).km);
  if (constraint.to === "center" || constraint.to === "place") {
    const anchor = constraint.point ?? target;
    return anchor ? within(distanceKm(home, anchor)) : { km: null, met: null };
  }
  const category = categoryFor[constraint.to];
  const found = category ? places?.[category] : null;
  if (!found) return { km: null, met: null };
  if (found.length) return within(Math.min(...found.map((p) => p.km)));
  // Looked, and none mapped that far out.
  return { km: null, met: constraint.maxKm <= LOOKUP_RADIUS_KM ? false : null };
}
