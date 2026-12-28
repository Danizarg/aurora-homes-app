import type { Listing, ListingMode } from "../../types";
import type { Distances, ScoredListing, SearchCriteria, SearchResult } from "../../types/search";
import { isSupabaseConfigured } from "../supabase/client";
import { fetchPublishedListings } from "../supabase/listings";
import { coordsFor } from "../geo/cities";
import { boundsAround, boundsContain } from "../geo/bounds";
import { nearby } from "../geo/around";
import { evaluateCriteria, overall, type PlacesByCategory } from "../geo/nearby";
import { categoriesFor, measure } from "../geo/proximity";
import { priceNumber } from "../listings/presentation";

/** Radius used when a named destination has no matches at all. */
const WIDEN_KM = 80;

/**
 * The one property search. Map mode, list mode and Zouza all call this with
 * the same SearchCriteria, so they can never disagree. The only source is the
 * published listings in the database. Attribute filters run locally; distances and
 * surroundings are then measured against places looked up for all homes at once
 * (see geo/around.ts), in a straight line.
 */

const modesForIntent: Record<NonNullable<SearchCriteria["intent"]>, ListingMode[]> = {
  buy: ["buy"],
  rent: ["rent", "live"],
  stay: ["stay"],
};

let remoteCache: { at: number; listings: Listing[] } | null = null;
const REMOTE_TTL_MS = 60_000;

async function allSources(): Promise<{ listing: Listing }[]> {
  if (!isSupabaseConfigured) return [];
  if (!remoteCache || Date.now() - remoteCache.at >= REMOTE_TTL_MS) {
    remoteCache = { at: Date.now(), listings: await fetchPublishedListings() };
  }
  return remoteCache.listings.map((listing) => ({ listing }));
}

export function invalidateRemoteListings() {
  remoteCache = null;
}

/** Listings that have their own coordinates (never the city fallback) — the only ones the map may pin. */
export function hasOwnCoordinates(l: Listing) {
  return typeof l.lat === "number" && typeof l.lng === "number";
}

function matchesAttributes(l: Listing, c: SearchCriteria) {
  if (c.intent && !modesForIntent[c.intent].includes(l.mode)) return false;
  if (c.propertyTypes?.length && !c.propertyTypes.includes(l.property_type)) return false;
  const price = priceNumber(l);
  if (c.budgetMax != null && price > c.budgetMax) return false;
  if (c.budgetMin != null && price < c.budgetMin) return false;
  if (c.bedroomsMin != null && l.bedrooms < c.bedroomsMin) return false;
  if (c.bathroomsMin != null && l.bathrooms < c.bathroomsMin) return false;
  if (c.areaMin != null && l.size_m2 < c.areaMin) return false;
  if (c.areaMax != null && l.size_m2 > c.areaMax) return false;
  if (c.pool && !l.pool) return false;
  if (c.garage && !l.garage) return false;
  if (c.furnished && !l.furnished) return false;
  if (c.seaView && !l.sea_view) return false;
  if (c.pets && !l.pets_allowed) return false;
  if (c.verifiedOnly && !l.verified_property) return false;
  if (c.rentalDuration === "short" && l.mode !== "stay") return false;
  if (c.rentalDuration === "long" && l.mode === "stay") return false;
  if (c.queryText?.trim()) {
    const q = c.queryText.trim().toLowerCase();
    const hay = `${l.title} ${l.address_area} ${l.city} ${l.country} ${l.description}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

function matchesGeography(l: Listing, c: SearchCriteria) {
  const point = coordsFor(l);
  if (c.bounds && !boundsContain(c.bounds, point)) return false;
  if (c.target && !c.bounds) {
    // A named destination without a viewport: use its box, padded a little so
    // homes just outside a tight extent still count.
    const b = c.target.bounds;
    const padLat = (b.north - b.south) * 0.25;
    const padLng = (b.east - b.west) * 0.25;
    if (!boundsContain({ north: b.north + padLat, south: b.south - padLat, east: b.east + padLng, west: b.west - padLng }, point)) {
      // Fall back to a name match so a listing whose coordinates are the city centre still appears.
      const label = c.target.label.toLowerCase();
      if (!label.includes(l.city.toLowerCase()) && !label.includes(l.address_area.toLowerCase())) return false;
    }
  }
  return true;
}

function sortItems(items: ScoredListing[], c: SearchCriteria) {
  if (c.sort === "price_asc") items.sort((a, b) => priceNumber(a.listing) - priceNumber(b.listing));
  else if (c.sort === "price_desc") items.sort((a, b) => priceNumber(b.listing) - priceNumber(a.listing));
  else if (c.target) {
    const t = c.target.point;
    items.sort((a, b) => dist2(coordsFor(a.listing), t) - dist2(coordsFor(b.listing), t));
  }
  return items;
}

function dist2(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  return (a.lat - b.lat) ** 2 + (a.lng - b.lng) ** 2;
}

export interface SearchOptions {
  signal?: AbortSignal;
  /** Called as distances resolve so the UI can show partial results early. */
  onProgress?: (partial: SearchResult) => void;
}

export async function searchListings(criteria: SearchCriteria, options: SearchOptions = {}): Promise<SearchResult> {
  const sources = await allSources();
  if (options.signal?.aborted) throw new DOMException("aborted", "AbortError");

  let matched = sources.filter(({ listing }) => matchesAttributes(listing, criteria) && matchesGeography(listing, criteria));
  let widenedKm: number | undefined;
  if (matched.length === 0 && criteria.target && !criteria.bounds) {
    // Nothing inside the named place: look around it (real distance, sorted nearest first) and say so.
    const around = boundsAround(criteria.target.point, WIDEN_KM);
    matched = sources.filter(({ listing }) => matchesAttributes(listing, criteria) && boundsContain(around, coordsFor(listing)));
    if (matched.length > 0) widenedKm = WIDEN_KM;
  }
  const base: ScoredListing[] = matched.map(({ listing }) => ({ listing, distances: {} }));

  const constraints = criteria.distance ?? [];
  const around = criteria.surroundings?.on ? criteria.surroundings.criteria : [];
  if (constraints.length === 0 && around.length === 0) {
    const items = sortItems(base, criteria);
    return { items, matchedBeforeDistance: items.length, unknownDistance: 0, widenedKm };
  }

  /** The result for the homes whose surroundings are known by now; undefined means not looked up yet. */
  const evaluate = (places: Record<string, PlacesByCategory>): SearchResult => {
    const matches: ScoredListing[] = [];
    const unchecked: ScoredListing[] = [];
    let unknown = 0;
    for (const { listing } of base) {
      // Without a position of its own a home stands in the middle of its town. What is near
      // that point says nothing about the home, so its surroundings can't be checked.
      const found = hasOwnCoordinates(listing) ? places[listing.id] : {};
      if (!found) continue;
      const home = coordsFor(listing);
      const distances: Distances = {};
      const measured = constraints.map((c) => {
        const m = measure(home, c, found, criteria.target?.point);
        distances[c.to] = m.km;
        return m.met;
      });
      if (measured.includes(false)) continue;
      const surroundings = around.length ? evaluateCriteria(found, around) : undefined;
      const verdict = surroundings ? overall(surroundings) : "match";
      if (verdict === "no") continue;
      if (measured.includes(null)) unknown++;
      else (verdict === "match" ? matches : unchecked).push({ listing, distances, surroundings });
    }
    return {
      // Homes that couldn't be checked stay in the list, after the ones that do match.
      items: [...sortItems(matches, criteria), ...sortItems(unchecked, criteria)],
      matchedBeforeDistance: base.length,
      unknownDistance: unknown,
      unchecked: unchecked.length,
      widenedKm,
    };
  };

  const categories = [...new Set([...categoriesFor(constraints), ...around.map((c) => c.category)])];
  const homes = base.filter(({ listing }) => hasOwnCoordinates(listing)).map(({ listing }) => ({ id: listing.id, ...coordsFor(listing) }));
  const places = await nearby.placesAround(homes, categories, {
    signal: options.signal,
    onPart: (part) => options.onProgress?.(evaluate(part)),
  });
  if (options.signal?.aborted) throw new DOMException("aborted", "AbortError");
  return evaluate(places);
}
