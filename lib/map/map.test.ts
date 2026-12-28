import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMarkers, nextInGroup, PIN, PIN_SELECTED, pinAnchor, pinHeight, SELECTED_Z } from "./markers.ts";
import { fromPixel, metresToPixels, TILE, tilesFor, toPixel, zoomForSpan } from "./mercator.ts";

const a = { id: "a", lat: 36.5, lng: -4.9, price: "€900" };
const b = { id: "b", lat: 36.6, lng: -4.9, price: "€1,200" };

test("the pointer's tip is the coordinate for every kind of marker", () => {
  for (const kind of ["price", "selected", "cluster"] as const) {
    const { anchor, centerOffset } = pinAnchor(kind);
    assert.deepEqual(anchor, { x: 0.5, y: 1 });
    // Moving the middle up by half the height puts the bottom edge on the coordinate.
    assert.equal(centerOffset.y + pinHeight(kind) / 2, 0);
    assert.equal(centerOffset.x, 0);
  }
  assert.ok(PIN.pointer >= 8 && PIN_SELECTED.pointer > PIN.pointer);
});

test("northern markers are drawn above southern ones, the selected one above all", () => {
  const markers = buildMarkers([a, b], [], a);
  const z = Object.fromEntries(markers.map((m) => [m.key, m.zIndex]));
  assert.ok(z.b > 0 && z["a-selected"] === SELECTED_Z && SELECTED_Z > z.b);
  assert.equal(markers.filter((m) => m.type === "home" && m.id === "a").length, 1, "never drawn twice");
  const [south, north] = [a, b].map((p) => buildMarkers([a, b], [], null).find((m) => m.key === p.id)!.zIndex);
  assert.ok(north > south);
});

test("a selected home inside a cluster still gets its own marker", () => {
  const cluster = { clusterId: 7, lat: 36.55, lng: -4.9, count: 2, stuck: false, ids: ["a", "b"] };
  const markers = buildMarkers([], [cluster], a);
  assert.deepEqual(markers.map((m) => m.type), ["cluster", "home"]);
  const home = markers[1];
  assert.ok(home.type === "home" && home.selected && home.lat === a.lat && home.group === undefined);
});

test("homes at one address can all be reached by tapping", () => {
  const cluster = { clusterId: 7, lat: 36.5, lng: -4.9, count: 3, stuck: true, ids: ["a", "b", "c"] };
  const home = buildMarkers([], [cluster], b).at(-1)!;
  assert.ok(home.type === "home" && home.group?.index === 1 && home.group.count === 3);
  assert.equal(nextInGroup(cluster.ids, null), "a");
  assert.equal(nextInGroup(cluster.ids, "a"), "b");
  assert.equal(nextInGroup(cluster.ids, "c"), "a");
  assert.equal(nextInGroup(cluster.ids, "elsewhere"), "a");
});

test("pixels and coordinates convert both ways", () => {
  for (const p of [a, { lat: -33.9, lng: 151.2 }, { lat: 64.1, lng: -21.9 }]) {
    const back = fromPixel(toPixel(p, 12), 12);
    assert.ok(Math.abs(back.lat - p.lat) < 1e-6 && Math.abs(back.lng - p.lng) < 1e-6);
  }
  assert.deepEqual(toPixel({ lat: 0, lng: 0 }, 1), { x: TILE, y: TILE });
  assert.ok(Math.abs(metresToPixels(40_075_016, 0, 0) - TILE) < 0.01);
});

test("tiles cover the whole view and no more than one ring of it", () => {
  const tiles = tilesFor(a, 14, 800, 600);
  assert.ok(Math.min(...tiles.map((t) => t.left)) <= 0 && Math.max(...tiles.map((t) => t.left + TILE)) >= 800);
  assert.ok(Math.min(...tiles.map((t) => t.top)) <= 0 && Math.max(...tiles.map((t) => t.top + TILE)) >= 600);
  assert.ok(tiles.length <= 5 * 4);
  assert.ok(tilesFor({ lat: 0, lng: 179.9 }, 3, 800, 600).every((t) => t.x >= 0 && t.x < 8));
});

test("a span always fits the view it was zoomed for", () => {
  for (const span of [0.01, 0.2, 9]) {
    const zoom = zoomForSpan(span, 800);
    assert.ok((span / 360) * TILE * 2 ** zoom <= 800);
  }
});
