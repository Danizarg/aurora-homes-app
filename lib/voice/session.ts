import { createVad, type VadOptions } from "./vad.ts";

/**
 * Voice mode, as a state machine. The person opens it once; from then on the microphone
 * listens turn after turn until they mute it or close it. Plain TypeScript: the real
 * microphone and clock are handed in, so every rule below is tested in node.
 *
 * The rules:
 *  - The microphone is only ever on while the session is open, not muted, she is not
 *    speaking and nothing is being worked out. Muted means off, not "ignored".
 *  - A turn ends when the input level goes quiet after speech (see vad.ts). Only turns
 *    with speech in them are transcribed; everything else is deleted on the phone.
 *  - While nobody talks the recording is started over every few seconds, so a long
 *    silence neither grows a file nor ends up in front of the next sentence.
 *  - Microphone changes run one after another, so "she starts speaking" and "start
 *    recording" can never overlap.
 */
export interface Mic {
  /** Turns the microphone on and begins a fresh recording. Throws a VoiceError when it can't. */
  start(): Promise<void>;
  /** Loudness now, in dBFS; null when the microphone is not delivering. */
  level(): number | null;
  /** Ends the recording and throws it away. */
  discard(): Promise<void>;
  /** Ends the recording; the returned function turns it into words ("" for none). */
  finish(): Promise<() => Promise<string>>;
  /** Muted or closed: let go of the microphone altogether. */
  release(): Promise<void>;
}

/** An error the person can act on; `key` is a message key. */
export class VoiceError extends Error {
  readonly key: string;
  constructor(key: string) {
    super(key);
    this.key = key;
  }
}

export type VoicePhase =
  /** Voice mode is closed. */
  | "off"
  /** Opened; the microphone is being switched on. */
  | "starting"
  | "listening"
  /** Someone is talking. */
  | "hearing"
  /** Working out what was said, or what to answer. */
  | "thinking"
  /** She is speaking, so the microphone waits. */
  | "paused"
  | "muted";

export interface VoiceSnapshot {
  open: boolean;
  muted: boolean;
  phase: VoicePhase;
  /** Message key of the last problem, or null. */
  error: string | null;
}

export type OnWords = (text: string) => void | Promise<void>;

export interface VoiceSessionDeps {
  mic: Mic;
  /** Consent and permission. Resolves to a message key when voice mode can't open, null when it can. */
  prepare(): Promise<string | null>;
  now(): number;
  /** Calls `tick` repeatedly until the returned function is called. */
  every(ms: number, tick: () => void): () => void;
  onChange(snapshot: VoiceSnapshot): void;
  /** The live input level in dBFS, for drawing; null when the microphone is off. */
  onLevel(db: number | null): void;
  vad?: Partial<VadOptions>;
}

export const TICK_MS = 80;
/** While nobody is talking the recording starts over this often. */
export const ROTATE_MS = 12_000;
/** A microphone that delivers nothing for this long (a phone call took it) is started again. */
export const DEAD_MIC_MS = 4_000;
/** After this many failures in a row voice mode closes instead of trying for ever. */
export const MAX_FAILURES = 2;

export type VoiceSession = ReturnType<typeof createVoiceSession>;

export function createVoiceSession(deps: VoiceSessionDeps) {
  const { mic } = deps;
  const vad = createVad(deps.vad);

  let open = false;
  let muted = false;
  let speaking = false;
  let held = false;
  let working = false;
  /** Asking for consent and permission. */
  let preparing = false;
  /** "Done" was tapped: close once the last words are in. */
  let closeAfter = false;
  let capturing = false;
  /** Between two recordings of the same quiet stretch: to the person, still listening. */
  let restarting = false;
  /** The microphone was used since it was last let go. */
  let holdsMic = false;
  let error: string | null = null;
  let onWords: OnWords | null = null;
  /** Bumped whenever an answer still on its way stops being wanted. */
  let epoch = 0;
  let failures = 0;
  let recordingSince = 0;
  let lastLevelAt = 0;
  let stopTicks: (() => void) | null = null;
  let queue: Promise<void> = Promise.resolve();
  let shown = "";

  const wanted = () => open && !preparing && !muted && !speaking && !held && !working;

  function snapshot(): VoiceSnapshot {
    const phase: VoicePhase = !open
      ? "off"
      : muted
        ? "muted"
        : speaking
          ? "paused"
          : preparing
            ? "starting"
            : working || held
              ? "thinking"
              : vad.hearing
                ? "hearing"
                : capturing || restarting
                  ? "listening"
                  : "starting";
    return { open, muted, phase, error };
  }

  function changed() {
    const s = snapshot();
    const key = JSON.stringify(s);
    if (key === shown) return;
    shown = key;
    deps.onChange(s);
  }

  /** One microphone change at a time, in order. */
  function run(job: () => Promise<void>): Promise<void> {
    queue = queue.then(job).catch(() => {});
    return queue;
  }

  async function micOn() {
    holdsMic = true;
    await mic.start();
    capturing = true;
    restarting = false;
    vad.reset();
    recordingSince = lastLevelAt = deps.now();
    stopTicks?.();
    stopTicks = deps.every(TICK_MS, tick);
  }

  /** Stops reading the level; the recording itself is ended by whoever calls this. */
  function micOff() {
    stopTicks?.();
    stopTicks = null;
    capturing = false;
    vad.reset();
    deps.onLevel(null);
  }

  function failed(key: string, fatal = false) {
    failures++;
    error = key;
    if (fatal || failures >= MAX_FAILURES) shut();
  }

  /** Brings the microphone in line with what is wanted now, however often that changed meanwhile. */
  function sync(): Promise<void> {
    changed();
    return run(async () => {
      while (capturing !== wanted()) {
        if (capturing) {
          micOff();
          await mic.discard().catch(() => {});
        } else {
          try {
            await micOn();
          } catch (e) {
            micOff();
            await mic.discard().catch(() => {});
            failed(e instanceof VoiceError ? e.key : "voice.error.start", true);
          }
        }
        changed();
      }
      if (holdsMic && !capturing && (!open || muted)) {
        holdsMic = false;
        await mic.release().catch(() => {});
      }
    });
  }

  /** Same session, clean recording: used while it is quiet. */
  function restart() {
    void run(async () => {
      if (!capturing || vad.hearing) return;
      restarting = true;
      micOff();
      await mic.discard().catch(() => {});
    }).then(sync);
  }

  function tick() {
    if (!capturing) return;
    const now = deps.now();
    const db = mic.level();
    deps.onLevel(db);
    if (db === null) {
      if (now - lastLevelAt >= DEAD_MIC_MS) {
        lastLevelAt = now;
        vad.reset();
        restart();
      }
      return;
    }
    lastLevelAt = now;
    const event = vad.push(db, now);
    if (event?.type === "end") return void take();
    if (event?.type === "drop") restart();
    else if (!vad.loud && now - recordingSince >= ROTATE_MS) {
      recordingSince = now;
      restart();
    }
    changed();
  }

  /** The turn is over: end the recording, get the words, hand them on, then listen again. */
  function take(): Promise<void> {
    const id = epoch;
    const handler = onWords;
    working = true;
    stopTicks?.();
    stopTicks = null;
    let read: (() => Promise<string>) | null = null;
    changed();
    return run(async () => {
      if (id !== epoch || !capturing) return;
      micOff();
      try {
        read = await mic.finish();
      } catch {
        await mic.discard().catch(() => {});
        failed("voice.error.start");
      }
    }).then(async () => {
      // Turning sound into words takes seconds: outside the queue, so her voice never waits for it.
      try {
        const text = read ? (await (read as () => Promise<string>)()).trim() : "";
        if (id !== epoch) return;
        if (closeAfter) {
          shut();
          void sync();
        }
        if (text) {
          failures = 0;
          error = null;
          await handler?.(text);
        }
      } catch {
        if (id === epoch) failed("voice.error.transcribe", closeAfter);
        if (!open) void sync();
      } finally {
        if (id === epoch) {
          working = false;
          void sync();
        }
      }
    });
  }

  function shut() {
    open = false;
    muted = false;
    working = false;
    preparing = false;
    closeAfter = false;
    restarting = false;
    onWords = null;
    epoch++;
  }

  return {
    snapshot,

    /** The app left the screen. Android reports that for its own permission dialog too, so not while asking. */
    background(): void {
      if (!open || preparing) return;
      shut();
      void sync();
    },

    /** The person opened voice mode. Opening it again only changes who gets the words, and unmutes. */
    async open(handler: OnWords): Promise<boolean> {
      onWords = handler;
      if (open) {
        muted = false;
        void sync();
        return true;
      }
      const id = ++epoch;
      error = null;
      failures = 0;
      open = true;
      muted = false;
      // Nothing is recorded until consent and permission have been given.
      preparing = true;
      changed();
      const problem = await deps.prepare().catch(() => "voice.error.start");
      if (id !== epoch) return false;
      preparing = false;
      if (problem) {
        error = problem;
        shut();
      }
      await sync();
      return open;
    },

    /** Closes voice mode. Resolves once the microphone is off. */
    close(): Promise<void> {
      shut();
      return sync();
    },

    /** "Done": what is being said right now still counts, then voice mode closes. */
    finish(): Promise<void> {
      if (open && (working || (capturing && vad.hearing))) {
        closeAfter = true;
        return working ? Promise.resolve() : take();
      }
      shut();
      return sync();
    },

    setMuted(value: boolean): Promise<void> {
      if (!open || muted === value) return Promise.resolve();
      muted = value;
      return sync();
    },

    /** She starts or stops speaking. Resolves when the microphone is really off, so her voice can start. */
    setSpeaking(value: boolean): Promise<void> {
      if (speaking === value) return queue;
      speaking = value;
      return sync();
    },

    /** Nobody is waiting for an answer right now (a flight, a search): the microphone rests. */
    hold(value: boolean): void {
      if (held === value) return;
      held = value;
      void sync();
    },

    /** The question changed: forget what is being said or transcribed for the old one. */
    drop(): void {
      if (closeAfter) shut();
      else {
        // While consent is being asked nothing is under way, and opening must not be undone.
        if (!preparing) epoch++;
        working = false;
      }
      void run(async () => {
        if (!capturing) return;
        micOff();
        await mic.discard().catch(() => {});
      }).then(sync);
    },

    /** The microphone itself reports a problem (browser speech recognition does). */
    fail(key: string): void {
      if (!open) return;
      failed(key, true);
      void sync();
    },
  };
}
