import { distanceKm, type GeoPoint, type NearbyCategory, type NearbyPlace, type PlacesByCategory } from "./nearby.ts";

/**
 * Places around many homes, from the website's shared answer (POST /api/nearby). Platform
 * pieces are handed in, so node tests run it against canned answers.
 *
 * It is careful with a shared service: homes in the same ~100 m share one lookup, answers are
 * kept on the device for a week, requests go one at a time, and after a failure it stops asking
 * for a while. Whatever could not be looked up is null, never an empty list.
 */
export interface NearbyClientDeps {
  /** Sends the request; resolves to the status and, when there is one, the parsed answer. Throws when offline. */
  post(body: { points: (GeoPoint & { id: string })[]; categories: NearbyCategory[] }): Promise<{ status: number; body: unknown }>;
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
  now(): number;
}

type StoredPlace = Pick<NearbyPlace, "id" | "name" | "point">;

export interface NearbyOptions {
  signal?: { readonly aborted: boolean };
  /** Called as answers arrive, with the homes that are settled so far. */
  onPart?: (places: Record<string, PlacesByCategory>) => void;
}

/** The endpoint takes at most this many points. */
export const POINTS_PER_REQUEST = 12;
/** Areas looked up for one search; the rest stay unchecked until the search is narrower. */
export const MAX_AREAS = 60;
export const KEEP_MS = 7 * 24 * 60 * 60_000;

/** How long to leave the service alone, by what it answered. */
export function pauseAfter(status: number): number {
  if (status === 404) return 10 * 60_000; // not deployed there yet
  if (status === 429) return 60_000;
  return 30_000;
}

/** About 100 m, the same rounding the website stores by. It is also all the server gets to know of a home's position. */
export const areaOf = (p: GeoPoint) => `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`;

function readPlaces(value: unknown): StoredPlace[] | null {
  if (!Array.isArray(value)) return null;
  return value.flatMap((p: Partial<NearbyPlace> | null) =>
    p && typeof p.id === "string" && Number.isFinite(p.point?.lat) && Number.isFinite(p.point?.lng)
      ? [{ id: p.id, name: typeof p.name === "string" ? p.name : "", point: { lat: p.point!.lat, lng: p.point!.lng } }]
      : []
  );
}

export function createNearbyClient(deps: NearbyClientDeps) {
  const memory = new Map<string, { at: number; places: StoredPlace[] }>();
  let pausedUntil = 0;
  let queue: Promise<unknown> = Promise.resolve();

  const keyOf = (area: string, category: NearbyCategory) => `zouza.near.${category}.${area}`;
  const fresh = (at: number) => deps.now() - at < KEEP_MS;

  async function recall(area: string, category: NearbyCategory): Promise<boolean> {
    const key = keyOf(area, category);
    const held = memory.get(key);
    if (held && fresh(held.at)) return true;
    try {
      const saved = JSON.parse((await deps.read(key)) ?? "null") as { at?: number; places?: unknown } | null;
      const places = readPlaces(saved?.places);
      if (!places || typeof saved?.at !== "number" || !fresh(saved.at)) return false;
      memory.set(key, { at: saved.at, places });
      return true;
    } catch {
      return false;
    }
  }

  async function ask(areas: string[], categories: NearbyCategory[]): Promise<void> {
    if (deps.now() < pausedUntil) return;
    const points = areas.map((id) => {
      const [lat, lng] = id.split(",").map(Number);
      return { id, lat, lng };
    });
    let answer: Awaited<ReturnType<NearbyClientDeps["post"]>>;
    try {
      answer = await deps.post({ points, categories });
    } catch {
      answer = { status: 0, body: null };
    }
    const found = answer.status === 200 ? (answer.body as { places?: Record<string, Record<string, unknown>> } | null)?.places : null;
    if (!found || typeof found !== "object") {
      pausedUntil = deps.now() + pauseAfter(answer.status);
      return;
    }
    const at = deps.now();
    for (const area of areas) {
      for (const category of categories) {
        const places = readPlaces(found[area]?.[category]);
        // null: that one lookup failed. Not remembered, so the next search asks again.
        if (!places) continue;
        memory.set(keyOf(area, category), { at, places });
        void deps.write(keyOf(area, category), JSON.stringify({ at, places })).catch(() => {});
      }
    }
  }

  function answerFor(home: GeoPoint, categories: NearbyCategory[]): PlacesByCategory {
    const out: PlacesByCategory = {};
    for (const category of categories) {
      const held = memory.get(keyOf(areaOf(home), category));
      out[category] = held && fresh(held.at) ? held.places.map((p) => ({ ...p, category, km: distanceKm(home, p.point) })).sort((a, b) => a.km - b.km) : null;
    }
    return out;
  }

  return {
    /** The nearest places of each category for each home, null for a category that couldn't be looked up. */
    async placesAround(homes: (GeoPoint & { id: string })[], categories: NearbyCategory[], options: NearbyOptions = {}): Promise<Record<string, PlacesByCategory>> {
      const areas = [...new Set(homes.map(areaOf))];
      const missing: string[] = [];
      await Promise.all(
        areas.map(async (area) => {
          const known = await Promise.all(categories.map((c) => recall(area, c)));
          if (known.includes(false)) missing.push(area);
        })
      );
      const wanted = new Set(missing);
      const todo = areas.filter((a) => wanted.has(a)).slice(0, MAX_AREAS);
      const open = new Set(todo);
      const settled = () => Object.fromEntries(homes.filter((h) => !open.has(areaOf(h))).map((h) => [h.id, answerFor(h, categories)]));

      for (let i = 0; i < todo.length; i += POINTS_PER_REQUEST) {
        const chunk = todo.slice(i, i + POINTS_PER_REQUEST);
        const turn = queue.then(async () => {
          // A newer search has replaced this one: don't spend a request on it.
          if (options.signal?.aborted) return;
          // An earlier search may have fetched some of these while this one waited.
          const still: string[] = [];
          for (const area of chunk) if (!categories.every((c) => memory.has(keyOf(area, c)))) still.push(area);
          if (still.length) await ask(still, categories);
        });
        queue = turn.catch(() => {});
        await turn;
        if (options.signal?.aborted) break;
        for (const area of chunk) open.delete(area);
        if (open.size) options.onPart?.(settled());
      }
      open.clear();
      return settled();
    },
    /** Someone tapped "try again": ask even if the last failure was a moment ago. */
    retry() {
      pausedUntil = 0;
    },
  };
}
