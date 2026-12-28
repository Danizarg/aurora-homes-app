import { test } from "node:test";
import assert from "node:assert/strict";
import { createVad, dbFromSamples, levelFromDb, type VadEvent } from "./vad.ts";

const STEP = 80;

/** Plays levels at the app's own pace; each entry is [dB, how long in ms]. */
function play(vad: ReturnType<typeof createVad>, parts: [number | ((i: number) => number), number][], from = 0) {
  const events: (VadEvent & { at: number })[] = [];
  let at = from;
  for (const [db, ms] of parts) {
    for (let i = 0; i * STEP < ms; i++) {
      const e = vad.push(typeof db === "function" ? db(i) : db, at);
      if (e) events.push({ ...e, at });
      at += STEP;
    }
  }
  return { events, at };
}

/** Talking: mostly loud with a dip between words. */
const talking = (i: number) => (i % 6 === 5 ? -48 : -18);

test("silence never becomes a turn", () => {
  assert.deepEqual(play(createVad(), [[-55, 60_000]]).events, []);
  assert.deepEqual(play(createVad(), [[-160, 10_000], [-Infinity, 10_000]]).events, []);
});

test("speech then a pause is one turn, ended by the pause", () => {
  const { events } = play(createVad(), [[-55, 1000], [talking, 2000], [-55, 2000]]);
  assert.deepEqual(events.map((e) => e.type), ["start", "end"]);
  const end = events[1];
  assert.ok(end.type === "end" && end.reason === "silence" && end.voicedMs > 1000);
  // The pause that ends it is the configured one, not a hair-trigger.
  assert.ok(end.at >= 3000 + 1200 && end.at <= 3000 + 1600, `ended at ${end.at}`);
});

test("a short pause between words does not end the turn", () => {
  const { events } = play(createVad(), [[-55, 1000], [talking, 1000], [-55, 800], [talking, 1000], [-55, 2000]]);
  assert.deepEqual(events.map((e) => e.type), ["start", "end"]);
});

test("two sentences with a real pause are two turns", () => {
  const { events } = play(createVad(), [[-55, 1000], [talking, 1500], [-55, 2000], [talking, 1500], [-55, 2000]]);
  assert.deepEqual(events.map((e) => e.type), ["start", "end", "start", "end"]);
});

test("a knock is ignored and a cough is dropped, not transcribed", () => {
  assert.deepEqual(play(createVad(), [[-55, 1000], [-10, 80], [-55, 2000]]).events, []);
  const cough = play(createVad({ minVoicedMs: 400 }), [[-55, 1000], [-10, 240], [-55, 2000]]).events;
  assert.deepEqual(cough.map((e) => e.type), ["start", "drop"]);
});

test("a steady noise is the room, not a voice", () => {
  // From the first reading, and when a fan is switched on halfway.
  assert.deepEqual(play(createVad(), [[-30, 20_000]]).events, []);
  const fan = play(createVad(), [[-55, 3000], [-30, 30_000]]).events;
  assert.ok(fan.length <= 2 && fan.every((e) => e.at < 9000), "the fan stops counting within seconds");
});

test("a meter warming up does not turn the room into a voice", () => {
  assert.deepEqual(play(createVad(), [[-160, 300], [-40, 10_000]]).events, []);
});

test("a short answer is heard on phones that report no level at all in silence", () => {
  const word = [-25, -15, -20, -30];
  const { events } = play(createVad(), [[-160, 2000], [(i) => word[i], 320], [-160, 2000]]);
  assert.deepEqual(events.map((e) => e.type), ["start", "end"]);
});

test("speech is still heard over a steady noise", () => {
  const { events } = play(createVad(), [[-36, 2000], [(i) => (i % 6 === 5 ? -36 : -12), 2000], [-36, 2000]]);
  assert.deepEqual(events.map((e) => e.type), ["start", "end"]);
});

test("one turn is never longer than the cap", () => {
  const { events } = play(createVad({ maxMs: 5000 }), [[-55, 1000], [talking, 6000]]);
  const end = events[1];
  assert.ok(end.type === "end" && end.reason === "limit");
  assert.ok(end.at - events[0].at <= 5100);
});

test("reset forgets a half-heard turn", () => {
  const vad = createVad();
  const { at } = play(vad, [[-55, 1000], [talking, 1000]]);
  assert.equal(vad.hearing, true);
  vad.reset();
  assert.equal(vad.hearing, false);
  assert.deepEqual(play(vad, [[-55, 3000]], at).events, []);
});

test("levels for drawing follow the input", () => {
  assert.equal(levelFromDb(null), 0);
  assert.equal(levelFromDb(-160), 0);
  assert.equal(levelFromDb(0), 1);
  assert.ok(levelFromDb(-20) > levelFromDb(-35));
  assert.equal(dbFromSamples(new Float32Array(64)), -80);
  assert.ok(Math.abs(dbFromSamples(new Float32Array(64).fill(0.1)) + 20) < 0.01);
});
