import AsyncStorage from "@react-native-async-storage/async-storage";
import { nearby } from "./around";
import { distanceKm, type GeoPoint } from "./distance";
import type { NearbyCategory } from "./nearby";

export type PlaceCategory =
  | "supermarket"
  | "shopping"
  | "food"
  | "health"
  | "transport"
  | "beach"
  | "education"
  | "leisure";

export interface NearbyPlace {
  id: string;
  /** "" when the map has none; screens then say what kind of place it is (placeName in components/map/placeText.ts). */
  name: string;
  category: PlaceCategory;
  km: number;
  point: GeoPoint;
}

/** Places around one home, and the categories that could not be looked up (never "there are none"). */
export interface NearbyPlaces {
  places: NearbyPlace[];
  unchecked: PlaceCategory[];
}

export const PLACE_CATEGORIES: PlaceCategory[] = ["supermarket", "shopping", "food", "health", "transport", "beach", "education", "leisure"];

const USER_AGENT = "Zouza/1.0 (https://zouza.ai)";
const TIMEOUT_MS = 10_000;
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PER_CATEGORY = 4;
/** Bus stops are everywhere; cap them so transport doesn't crowd the list. */
const PER_CATEGORY_TRANSPORT = 3;

// ------------------------------------------------------------ classification

function categorise(key: string | undefined, value: string | undefined): PlaceCategory | null {
  if (key === "shop") {
    if (value === "supermarket" || value === "convenience" || value === "greengrocer") return "supermarket";
    if (value === "mall" || value === "department_store" || value === "bakery" || value === "clothes") return "shopping";
    return null;
  }
  if (key === "amenity") {
    if (value === "restaurant" || value === "cafe" || value === "bar" || value === "fast_food") return "food";
    if (value === "pharmacy" || value === "hospital" || value === "clinic" || value === "doctors") return "health";
    if (value === "school" || value === "kindergarten" || value === "university") return "education";
    if (value === "bus_station") return "transport";
    return null;
  }
  if (key === "highway" && value === "bus_stop") return "transport";
  if (key === "railway" && (value === "station" || value === "halt")) return "transport";
  if (key === "public_transport" && value === "station") return "transport";
  if (key === "natural" && value === "beach") return "beach";
  if (key === "leisure" && (value === "park" || value === "fitness_centre" || value === "sports_centre")) return "leisure";
  return null;
}

async function fetchJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, headers: { accept: "application/json", "user-agent": USER_AGENT, ...(init.headers ?? {}) }, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

// ------------------------------------------------------------ zouza.ai (primary)
// The website looks places up once and keeps the answer for everybody.

const fromCategory: Record<NearbyCategory, PlaceCategory> = {
  school: "education", supermarket: "supermarket", park: "leisure", transit: "transport", healthcare: "health", food: "food", beach: "beach",
};
const SHARED_CATEGORIES = Object.keys(fromCategory) as NearbyCategory[];
/** The website looks 5 km out; past this a place isn't "nearby" on a listing page. */
const LIST_RADIUS_KM = 3;

/** null when the website couldn't answer at all. */
async function fromWebsite(point: GeoPoint): Promise<NearbyPlaces | null> {
  const { home } = await nearby.placesAround([{ id: "home", ...point }], SHARED_CATEGORIES);
  const unchecked = SHARED_CATEGORIES.filter((c) => !home[c]);
  if (unchecked.length === SHARED_CATEGORIES.length) return null;
  const places = SHARED_CATEGORIES.flatMap((c) =>
    (home[c] ?? [])
      .filter((p) => p.km <= LIST_RADIUS_KM)
      .map((p) => ({ ...p, category: fromCategory[c] }))
  );
  return { places, unchecked: unchecked.map((c) => fromCategory[c]) };
}

// ------------------------------------------------------------ Photon (fallback)
// komoot's Photon, asked directly for one opened listing when the website can't
// answer. It is a shared free service that throttles: never use it for a search
// over many homes. Three requests keep the mix balanced (daily needs / food /
// transport & leisure).

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: { osm_id?: number; osm_type?: string; osm_key?: string; osm_value?: string; name?: string };
}

const photonGroups: { covers: PlaceCategory[]; tags: string[]; radiusKm: number; limit: number }[] = [
  { covers: ["supermarket", "shopping", "health", "education"], tags: ["shop:supermarket", "shop:convenience", "shop:greengrocer", "shop:bakery", "shop:mall", "shop:department_store", "amenity:pharmacy", "amenity:hospital", "amenity:clinic", "amenity:school"], radiusKm: 1.5, limit: 30 },
  { covers: ["food"], tags: ["amenity:restaurant", "amenity:cafe", "amenity:bar"], radiusKm: 1.2, limit: 15 },
  { covers: ["transport", "beach", "leisure"], tags: ["highway:bus_stop", "railway:station", "amenity:bus_station", "natural:beach", "leisure:park", "leisure:fitness_centre", "leisure:sports_centre"], radiusKm: 3, limit: 30 },
];

async function fromPhoton(point: GeoPoint): Promise<NearbyPlaces> {
  const results = await Promise.allSettled(
    photonGroups.map((g) => {
      const tags = g.tags.map((t) => `osm_tag=${encodeURIComponent(t)}`).join("&");
      const url = `https://photon.komoot.io/reverse?lat=${point.lat}&lon=${point.lng}&radius=${g.radiusKm}&limit=${g.limit}&${tags}`;
      return fetchJson<{ features?: PhotonFeature[] }>(url);
    })
  );
  const fulfilled = results.filter((r): r is PromiseFulfilledResult<{ features?: PhotonFeature[] }> => r.status === "fulfilled");
  if (fulfilled.length === 0) throw new Error("Photon unavailable");

  const places: NearbyPlace[] = [];
  for (const r of fulfilled) {
    for (const f of r.value.features ?? []) {
      const { osm_key, osm_value, name, osm_id, osm_type } = f.properties;
      const category = categorise(osm_key, osm_value);
      if (!category) continue;
      const [lng, lat] = f.geometry.coordinates;
      places.push({
        id: `${osm_type ?? "x"}/${osm_id ?? `${lat},${lng}`}`,
        name: name ?? "",
        category,
        point: { lat, lng },
        km: distanceKm(point, { lat, lng }),
      });
    }
  }
  return { places, unchecked: photonGroups.filter((_, i) => results[i].status === "rejected").flatMap((g) => g.covers) };
}

// ------------------------------------------------------------ Overpass (last resort)

interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://lz4.overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

function overpassQuery({ lat, lng }: GeoPoint) {
  const near = (m: number) => `(around:${m},${lat},${lng})`;
  return `[out:json][timeout:10];
(
  node["shop"~"^(supermarket|convenience|greengrocer|mall|department_store|bakery)$"]${near(1500)};
  node["amenity"~"^(restaurant|cafe|bar|pharmacy|hospital|clinic|school|university)$"]${near(1200)};
  node["highway"="bus_stop"]${near(700)};
  node["railway"~"^(station|halt)$"]${near(3000)};
  node["natural"="beach"]${near(3000)};
  way["natural"="beach"]${near(3000)};
  way["leisure"="park"]${near(1200)};
);
out center 80;`;
}

async function fromOverpass(point: GeoPoint): Promise<NearbyPlaces> {
  const query = overpassQuery(point);
  let elements: OverpassElement[] | null = null;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const json = await fetchJson<{ elements?: OverpassElement[]; remark?: string }>(endpoint, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: `data=${encodeURIComponent(query)}`,
      });
      // A query that ran out of time still answers 200, with part of the places and a remark.
      if (json.remark || !json.elements) throw new Error(json.remark ?? "no elements");
      elements = json.elements;
      break;
    } catch {
      // next mirror
    }
  }
  if (!elements) throw new Error("Overpass unavailable");

  const places = elements
    .map((el) => {
      const tags = el.tags ?? {};
      const entry = Object.entries(tags).find(([k, v]) => categorise(k, v));
      const lat = el.lat ?? el.center?.lat;
      const lon = el.lon ?? el.center?.lon;
      if (!entry || lat == null || lon == null) return null;
      const category = categorise(entry[0], entry[1])!;
      return {
        id: `${el.type}/${el.id}`,
        name: tags.name ?? tags["name:en"] ?? "",
        category,
        point: { lat, lng: lon },
        km: distanceKm(point, { lat, lng: lon }),
      };
    })
    .filter((p): p is NearbyPlace => !!p);
  return { places, unchecked: [] };
}

// ------------------------------------------------------------ merge + cache

function tidy(places: NearbyPlace[]): NearbyPlace[] {
  const perCategory = new Map<PlaceCategory, number>();
  const seen = new Set<string>();
  const out: NearbyPlace[] = [];
  for (const p of [...places].sort((a, b) => a.km - b.km)) {
    // Two unnamed bus stops are two places; two entries with one name are one place.
    const key = p.name ? `${p.category}:${p.name.toLowerCase()}` : p.id;
    if (seen.has(key)) continue;
    const cap = p.category === "transport" ? PER_CATEGORY_TRANSPORT : PER_CATEGORY;
    const count = perCategory.get(p.category) ?? 0;
    if (count >= cap) continue;
    perCategory.set(p.category, count + 1);
    seen.add(key);
    out.push(p);
  }
  return out;
}

const memory = new Map<string, NearbyPlaces>();

function cacheKey(point: GeoPoint) {
  return `zouza.places.v2.${point.lat.toFixed(4)},${point.lng.toFixed(4)}`;
}

async function readCache(key: string): Promise<NearbyPlace[] | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at: number; places: NearbyPlace[] };
    return Date.now() - parsed.at < CACHE_TTL_MS ? parsed.places : null;
  } catch {
    return null;
  }
}

async function writeCache(key: string, places: NearbyPlace[]) {
  try {
    await AsyncStorage.setItem(key, JSON.stringify({ at: Date.now(), places }));
  } catch {
    // cache is best-effort
  }
}

/**
 * Places around one opened listing: supermarkets, cafés, healthcare, schools, transport,
 * beaches, parks. The website's shared answer first, then OpenStreetMap services directly,
 * and a week-long on-device cache so a listing opened once works instantly and offline.
 * Throws only when every source fails so the UI can offer a retry; categories that failed
 * on their own are named in `unchecked`, and such an answer isn't kept.
 */
export async function fetchNearbyPlaces(point: GeoPoint): Promise<NearbyPlaces> {
  const key = cacheKey(point);
  const inMemory = memory.get(key);
  if (inMemory) return inMemory;

  const cached = await readCache(key);
  if (cached) {
    const kept = { places: cached, unchecked: [] };
    memory.set(key, kept);
    return kept;
  }

  const found =
    (await fromWebsite(point).catch(() => null)) ??
    (await fromPhoton(point).catch(() => null)) ??
    (await fromOverpass(point).catch(() => null));
  if (!found) throw new Error("nearby.failed");

  const result = { places: tidy(found.places), unchecked: found.unchecked };
  if (result.unchecked.length === 0) {
    memory.set(key, result);
    void writeCache(key, result.places);
  }
  return result;
}
