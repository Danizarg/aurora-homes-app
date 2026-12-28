import { test } from "node:test";
import assert from "node:assert/strict";
import { createVoiceSession, DEAD_MIC_MS, ROTATE_MS, TICK_MS, VoiceError, type VoiceSnapshot } from "./session.ts";

const QUIET = -55;
const VOICE = -15;

/** A microphone and a clock under the test's control. */
function rig(options: { words?: string[]; problem?: string | null; startFails?: string; transcribeFails?: boolean } = {}) {
  const log: string[] = [];
  const heard: string[] = [];
  const words = options.words ?? [];
  let on = false;
  let db: number | null = QUIET;
  let clock = 0;
  let ticker: (() => void) | null = null;
  let last: VoiceSnapshot | null = null;
  let gate: Promise<void> | null = null;

  const session = createVoiceSession({
    mic: {
      async start() {
        if (options.startFails) throw new VoiceError(options.startFails);
        assert.equal(on, false, "started twice");
        on = true;
        log.push("on");
      },
      level: () => (on ? db : null),
      async discard() {
        if (on) log.push("discard");
        on = false;
      },
      async finish() {
        on = false;
        log.push("finish");
        return async () => {
          log.push("transcribe");
          if (gate) await gate;
          if (options.transcribeFails) throw new Error("offline");
          return words.shift() ?? "";
        };
      },
      async release() {
        log.push("release");
      },
    },
    prepare: async () => options.problem ?? null,
    now: () => clock,
    every: (_ms, tick) => {
      ticker = tick;
      return () => {
        if (ticker === tick) ticker = null;
      };
    },
    onChange: (s) => {
      last = s;
    },
    onLevel: () => {},
  });

  const settle = async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve();
  };
  return {
    session,
    log,
    heard,
    settle,
    listen: (text: string) => void heard.push(text),
    get on() {
      return on;
    },
    get phase() {
      return last?.phase;
    },
    get error() {
      return last?.error;
    },
    holdTranscription() {
      let open = () => {};
      gate = new Promise((resolve) => (open = resolve));
      return async () => {
        gate = null;
        open();
        await settle();
      };
    },
    async play(level: number | null, ms: number) {
      db = level;
      for (let t = 0; t < ms; t += TICK_MS) {
        clock += TICK_MS;
        ticker?.();
        await settle();
      }
    },
    async sentence() {
      await this.play(QUIET, 400);
      for (let i = 0; i < 4; i++) {
        await this.play(VOICE, 320);
        await this.play(QUIET, 80);
      }
      await this.play(QUIET, 1500);
    },
  };
}

test("nothing listens until voice mode is opened, and never without permission", async () => {
  const r = rig({ problem: "voice.error.permission" });
  await r.session.setSpeaking(true);
  await r.session.setSpeaking(false);
  r.session.hold(true);
  r.session.hold(false);
  r.session.drop();
  await r.settle();
  assert.deepEqual(r.log, []);
  assert.equal(await r.session.open(r.listen), false);
  assert.deepEqual(r.log, []);
  assert.equal(r.phase, "off");
  assert.equal(r.error, "voice.error.permission");
});

test("one tap, many turns", async () => {
  const r = rig({ words: ["Marbella", "two bedrooms", "with a pool"] });
  assert.equal(await r.session.open(r.listen), true);
  await r.sentence();
  await r.sentence();
  await r.sentence();
  assert.deepEqual(r.heard, ["Marbella", "two bedrooms", "with a pool"]);
  assert.equal(r.on, true);
  assert.equal(r.phase, "listening");
});

test("silence is never transcribed and never piles up", async () => {
  const r = rig();
  await r.session.open(r.listen);
  await r.play(QUIET, ROTATE_MS * 3 + 1000);
  assert.equal(r.log.includes("transcribe"), false);
  assert.equal(r.log.filter((l) => l === "discard").length, 3);
  assert.equal(r.on, true);
});

test("starting over in the quiet never cuts into someone talking", async () => {
  const r = rig({ words: ["a long story"] });
  await r.session.open(r.listen);
  await r.play(QUIET, ROTATE_MS - 400);
  for (let i = 0; i < 10; i++) {
    await r.play(VOICE, 320);
    await r.play(QUIET, 80);
  }
  assert.equal(r.log.includes("discard"), false);
  await r.play(QUIET, 1500);
  assert.deepEqual(r.heard, ["a long story"]);
});

test("the microphone is off before she speaks and back on afterwards", async () => {
  const r = rig({ words: ["yes"] });
  await r.session.open(r.listen);
  await r.session.setSpeaking(true);
  assert.equal(r.on, false);
  assert.equal(r.phase, "paused");
  await r.play(VOICE, 5000);
  assert.equal(r.log.includes("transcribe"), false);
  await r.session.setSpeaking(false);
  assert.equal(r.on, true);
  await r.sentence();
  assert.deepEqual(r.heard, ["yes"]);
});

test("it does not listen while an answer is being worked out", async () => {
  const r = rig({ words: ["hello"] });
  let done = () => {};
  await r.session.open(() => new Promise<void>((resolve) => (done = resolve)));
  await r.sentence();
  assert.equal(r.on, false);
  assert.equal(r.phase, "thinking");
  // She answers out loud before the work is over: still off, with no gap in between.
  const speaking = r.session.setSpeaking(true);
  done();
  await speaking;
  await r.settle();
  assert.equal(r.on, false);
  await r.session.setSpeaking(false);
  assert.equal(r.on, true);
});

test("muted is off, and unmuting carries on without a new session", async () => {
  const r = rig({ words: ["next"] });
  await r.session.open(r.listen);
  await r.session.setMuted(true);
  assert.equal(r.on, false);
  assert.equal(r.phase, "muted");
  assert.equal(r.log.at(-1), "release");
  await r.session.setSpeaking(true);
  await r.session.setSpeaking(false);
  assert.equal(r.on, false, "her finishing a line does not unmute");
  await r.session.setMuted(false);
  await r.sentence();
  assert.deepEqual(r.heard, ["next"]);
});

test("closing stops the microphone and ignores words still on their way", async () => {
  const r = rig({ words: ["too late"] });
  await r.session.open(r.listen);
  const release = r.holdTranscription();
  await r.sentence();
  await r.session.close();
  assert.equal(r.on, false);
  assert.equal(r.log.at(-1), "release");
  await release();
  assert.deepEqual(r.heard, []);
  assert.equal(r.on, false);
  assert.equal(r.phase, "off");
});

test("closing while permission is being asked never starts the microphone", async () => {
  const r = rig();
  const opening = r.session.open(r.listen);
  await r.session.close();
  assert.equal(await opening, false);
  await r.settle();
  assert.equal(r.log.includes("on"), false);
});

test("going to the background closes it, but the permission dialog does not", async () => {
  const r = rig({ words: ["hello"] });
  const opening = r.session.open(r.listen);
  r.session.background();
  assert.equal(await opening, true);
  assert.equal(r.on, true);
  r.session.background();
  await r.settle();
  assert.equal(r.on, false);
  assert.equal(r.phase, "off");
});

test("a new question drops the answer to the old one", async () => {
  const r = rig({ words: ["old", "new"] });
  await r.session.open(r.listen);
  const release = r.holdTranscription();
  await r.sentence();
  r.session.drop();
  await release();
  assert.deepEqual(r.heard, []);
  await r.sentence();
  assert.deepEqual(r.heard, ["new"]);
});

test("done sends what is being said, then closes", async () => {
  const r = rig({ words: ["the last word"] });
  await r.session.open((text) => {
    r.listen(text);
    r.session.drop(); // what the listing guide does when it asks its next question
  });
  await r.play(QUIET, 400);
  await r.play(VOICE, 320);
  await r.play(QUIET, 80);
  await r.play(VOICE, 320);
  await r.session.finish();
  await r.settle();
  assert.deepEqual(r.heard, ["the last word"]);
  assert.equal(r.phase, "off");
  assert.equal(r.on, false);
});

test("done in the quiet just closes", async () => {
  const r = rig();
  await r.session.open(r.listen);
  await r.play(QUIET, 800);
  await r.session.finish();
  assert.equal(r.phase, "off");
  assert.equal(r.log.includes("transcribe"), false);
});

test("one failed transcription is forgiven, a second closes voice mode", async () => {
  const r = rig({ transcribeFails: true });
  await r.session.open(r.listen);
  await r.sentence();
  assert.equal(r.on, true);
  assert.equal(r.error, "voice.error.transcribe");
  await r.sentence();
  assert.equal(r.phase, "off");
  assert.equal(r.on, false);
  assert.equal(r.error, "voice.error.transcribe");
});

test("a microphone that can't start says why", async () => {
  const r = rig({ startFails: "voice.error.blocked" });
  assert.equal(await r.session.open(r.listen), false);
  assert.equal(r.phase, "off");
  assert.equal(r.error, "voice.error.blocked");
});

test("a microphone that goes dead is started again", async () => {
  const r = rig({ words: ["still here"] });
  await r.session.open(r.listen);
  await r.play(null, DEAD_MIC_MS + 500);
  assert.equal(r.log.filter((l) => l === "on").length, 2);
  await r.sentence();
  assert.deepEqual(r.heard, ["still here"]);
});

test("while held nothing is recorded", async () => {
  const r = rig();
  await r.session.open(r.listen);
  r.session.hold(true);
  await r.settle();
  assert.equal(r.on, false);
  assert.equal(r.phase, "thinking");
  r.session.hold(false);
  await r.settle();
  assert.equal(r.on, true);
});
