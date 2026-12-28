import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateCriteria, overall, type NearbyCriterion } from "./nearby.ts";
import { areaOf, createNearbyClient, KEEP_MS, MAX_AREAS, pauseAfter, POINTS_PER_REQUEST } from "./nearbyClient.ts";

const HOME = { id: "home", lat: 36.51, lng: -4.88 };
/** A place `km` north of the home. */
const place = (id: string, km: number, name = id) => ({ id, name, point: { lat: HOME.lat + km / 111.19, lng: HOME.lng } });

type Answer = { status: number; body: unknown } | "offline";
type Asked = { points: { id: string }[]; categories: string[] };

function rig(reply: (asked: Asked) => Answer) {
  const asked: Asked[] = [];
  const disk = new Map<string, string>();
  let clock = 1_000_000;
  const make = () =>
    createNearbyClient({
      post: async (body) => {
        asked.push(body);
        const answer = reply(body);
        if (answer === "offline") throw new Error("offline");
        return answer;
      },
      read: async (key) => disk.get(key) ?? null,
      write: async (key, value) => void disk.set(key, value),
      now: () => clock,
    });
  return { asked, make, client: make(), pass: (ms: number) => (clock += ms) };
}

/** Answers every asked point with the same places. */
const always = (places: Record<string, unknown>) => (asked: Asked): Answer => ({
  status: 200,
  body: { places: Object.fromEntries(asked.points.map((p) => [p.id, places])) },
});

const near: NearbyCriterion[] = [
  { category: "school", maxKm: 1 },
  { category: "park", maxKm: 0.5 },
];

test("all criteria have to be met", () => {
  const at = (category: "school" | "park", km: number) => ({ ...place(category, km), category, km });
  assert.equal(overall(evaluateCriteria({ school: [at("school", 0.8)], park: [at("park", 0.4)] }, near)), "match");
  assert.equal(overall(evaluateCriteria({ school: [at("school", 0.8)], park: [at("park", 0.6)] }, near)), "no");
  assert.equal(overall(evaluateCriteria({ school: [at("school", 0.8)], park: [] }, near)), "no");
});

test("a failed lookup is unknown, not absent, and one clear miss still rules a home out", () => {
  const unknown = evaluateCriteria({ school: null, park: [{ ...place("p", 0.4), category: "park", km: 0.4 }] }, near);
  assert.deepEqual(unknown.map((r) => r.met), [null, true]);
  assert.equal(overall(unknown), "unknown");
  assert.equal(overall(evaluateCriteria({ school: null, park: [] }, near)), "no");
  assert.equal(overall(evaluateCriteria(undefined, near)), "unknown");
});

test("nearest place and distance come from the home itself", async () => {
  const r = rig(always({ school: [place("far", 2), place("close", 0.7, "CEIP Mar")], park: [] }));
  const places = await r.client.placesAround([HOME], ["school", "park"]);
  const [school, park] = evaluateCriteria(places.home, near);
  assert.equal(school.nearest?.name, "CEIP Mar");
  assert.ok(Math.abs(school.nearest!.km - 0.7) < 0.01);
  assert.equal(school.met, true);
  assert.equal(park.met, false);
});

test("a missing endpoint reads as couldn't check, and is left alone for a while", async () => {
  const r = rig(() => ({ status: 404, body: null }));
  assert.deepEqual(await r.client.placesAround([HOME], ["school"]), { home: { school: null } });
  await r.client.placesAround([HOME], ["school"]);
  assert.equal(r.asked.length, 1);
  r.pass(pauseAfter(404) + 1);
  await r.client.placesAround([HOME], ["school"]);
  assert.equal(r.asked.length, 2);
  r.client.retry();
  await r.client.placesAround([HOME], ["school"]);
  assert.equal(r.asked.length, 3);
});

test("offline, throttled and garbled answers are all couldn't check", async () => {
  for (const answer of ["offline", { status: 429, body: { error: "Too many requests." } }, { status: 200, body: "<html>" }, { status: 200, body: null }] as Answer[]) {
    const r = rig(() => answer);
    assert.deepEqual(await r.client.placesAround([HOME], ["school"]), { home: { school: null } });
  }
});

test("one failed category does not spoil the others and is asked again next time", async () => {
  let working = false;
  const r = rig((asked) => always({ school: [place("s", 1)], park: working ? [] : null })(asked));
  const first = await r.client.placesAround([HOME], ["school", "park"]);
  assert.equal(first.home.school?.length, 1);
  assert.equal(first.home.park, null);
  working = true;
  assert.deepEqual((await r.client.placesAround([HOME], ["school", "park"])).home.park, []);
  await r.client.placesAround([HOME], ["school", "park"]);
  assert.equal(r.asked.length, 2, "everything is known by now");
});

test("answers are kept on the device for a week", async () => {
  const r = rig(always({ school: [place("s", 1)] }));
  await r.client.placesAround([HOME], ["school"]);
  await r.make().placesAround([HOME], ["school"]);
  assert.equal(r.asked.length, 1);
  r.pass(KEEP_MS + 1);
  await r.make().placesAround([HOME], ["school"]);
  assert.equal(r.asked.length, 2);
});

test("many homes: neighbours share a lookup, requests are batched and capped", async () => {
  const r = rig(always({ school: [] }));
  const homes = Array.from({ length: 200 }, (_, i) => ({ id: `h${i}`, lat: 36 + Math.floor(i / 2) * 0.01, lng: -4 }));
  const parts: number[] = [];
  const places = await r.client.placesAround(homes, ["school"], { onPart: (p) => parts.push(Object.keys(p).length) });
  assert.equal(r.asked.length, MAX_AREAS / POINTS_PER_REQUEST);
  assert.ok(r.asked.every((a) => a.points.length <= POINTS_PER_REQUEST));
  assert.equal(Object.keys(places).length, 200);
  assert.deepEqual(places.h0.school, []);
  assert.equal(places.h199.school, null, "beyond the cap is unchecked, not empty");
  assert.ok(parts.length > 0 && parts.every((n) => n < 200 || n === 200));
});

test("a search that was replaced stops asking", async () => {
  const signal = { aborted: false };
  const r = rig((asked) => {
    signal.aborted = true;
    return always({ school: [] })(asked);
  });
  const homes = Array.from({ length: 40 }, (_, i) => ({ id: `h${i}`, lat: 36 + i * 0.01, lng: -4 }));
  await r.client.placesAround(homes, ["school"], { signal });
  assert.equal(r.asked.length, 1);
});

test("only the rounded position leaves the phone", async () => {
  const r = rig(always({ school: [] }));
  await r.client.placesAround([{ id: "listing-42", lat: 36.512345, lng: -4.887654 }], ["school"]);
  assert.deepEqual(r.asked[0].points, [{ id: areaOf({ lat: 36.512345, lng: -4.887654 }), lat: 36.512, lng: -4.888 }]);
});
