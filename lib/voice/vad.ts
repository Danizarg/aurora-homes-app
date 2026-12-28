/**
 * Voice activity: input levels in, "speech started" and "speech ended" out. No audio, no
 * timers and no platform code, so node can test it; the caller reads the microphone's
 * level a dozen times a second and passes each reading in.
 *
 * What counts as speech is relative to the room. The background is the quietest moment of
 * the last few seconds: speech keeps dipping back to it between words, a fan or an air
 * conditioner never does, so a steady noise soon stops looking like someone talking.
 */
export interface VadOptions {
  /** Nothing quieter than this (dBFS) is speech, however silent the room is. */
  minSpeechDb: number;
  /** How far above the background a voice has to be to start a turn... */
  riseDb: number;
  /** ...and to keep it going. Lower than `riseDb`, so a sentence trailing off isn't cut. */
  fallDb: number;
  /** Loud for this long is a voice; shorter is a knock. */
  startMs: number;
  /** Quiet for this long after speech ends the turn. */
  endMs: number;
  /** A turn with less voice in it than this is thrown away. */
  minVoicedMs: number;
  /** Longest single turn; whatever was said by then is used. */
  maxMs: number;
  /** How far back the background is measured. */
  floorWindowMs: number;
  /** Readings needed to know the room before a turn can start. */
  settleMs: number;
}

export const VAD_DEFAULTS: VadOptions = {
  minSpeechDb: -46,
  riseDb: 12,
  fallDb: 8,
  startMs: 150,
  endMs: 1300,
  minVoicedMs: 200,
  maxMs: 30_000,
  floorWindowMs: 3000,
  settleMs: 250,
};

export type VadEvent =
  | { type: "start" }
  /** A turn worth transcribing. */
  | { type: "end"; reason: "silence" | "limit"; voicedMs: number }
  /** It began like speech and wasn't (a cough, a door): nothing to transcribe. */
  | { type: "drop" };

export interface Vad {
  push(db: number, atMs: number): VadEvent | null;
  reset(): void;
  /** Someone is talking (between "start" and "end"). */
  readonly hearing: boolean;
  /** Loud right now, even if not yet long enough to count as talking. */
  readonly loud: boolean;
}

/** Meters report total silence as -160 or -Infinity; nothing below this is told apart. */
const DB_MIN = -80;
const WARM_UP_MS = 500;
/** A background louder than this would leave no room for a voice above it. */
const FLOOR_MAX = -25;

export function createVad(options: Partial<VadOptions> = {}): Vad {
  const o = { ...VAD_DEFAULTS, ...options };
  let readings: { at: number; db: number }[] = [];
  let firstAt: number | null = null;
  let lastAt: number | null = null;
  let loudSince: number | null = null;
  let startedAt = 0;
  let quietSince: number | null = null;
  let voicedMs = 0;
  let hearing = false;

  function begin() {
    loudSince = null;
    quietSince = null;
    voicedMs = 0;
    hearing = false;
  }

  return {
    get hearing() {
      return hearing;
    },
    get loud() {
      return hearing || loudSince !== null;
    },
    reset() {
      readings = [];
      firstAt = null;
      lastAt = null;
      begin();
    },
    push(raw, at) {
      const db = Number.isFinite(raw) ? Math.min(0, Math.max(DB_MIN, raw)) : DB_MIN;
      firstAt ??= at;
      const step = lastAt === null ? 0 : Math.max(0, at - lastAt);
      lastAt = at;
      // A meter that has only just been switched on reports nothing at all for a moment. That is
      // not the room; taken for it, the room's own hum would sound like a voice above it.
      if (db > DB_MIN || at - firstAt >= WARM_UP_MS) readings.push({ at, db });
      while (readings.length > 1 && readings[0].at < at - o.floorWindowMs) readings.shift();
      let floor = FLOOR_MAX;
      for (const r of readings) if (r.db < floor) floor = r.db;

      if (!hearing) {
        if (db < Math.max(o.minSpeechDb, floor + o.riseDb)) {
          loudSince = null;
          return null;
        }
        loudSince ??= at;
        if (at - loudSince < o.startMs || at - firstAt < o.settleMs) return null;
        startedAt = loudSince;
        voicedMs = at - loudSince + step;
        loudSince = null;
        quietSince = null;
        hearing = true;
        return { type: "start" };
      }

      if (db >= Math.max(o.minSpeechDb, floor + o.fallDb)) {
        voicedMs += step;
        quietSince = null;
      } else quietSince ??= at;

      const reason = quietSince !== null && at - quietSince >= o.endMs ? "silence" : at - startedAt >= o.maxMs ? "limit" : null;
      if (!reason) return null;
      const voiced = voicedMs;
      begin();
      return voiced >= o.minVoicedMs ? { type: "end", reason, voicedMs: voiced } : { type: "drop" };
    },
  };
}

/** A meter reading as 0..1 for drawing: a quiet room sits at 0, a raised voice near 1. */
export function levelFromDb(db: number | null): number {
  if (db === null || !Number.isFinite(db)) return 0;
  return Math.min(1, Math.max(0, (db + 52) / 42));
}

/** Loudness (dBFS) of a block of samples between -1 and 1. */
export function dbFromSamples(samples: ArrayLike<number>): number {
  if (samples.length === 0) return DB_MIN;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  const rms = Math.sqrt(sum / samples.length);
  return rms > 0 ? Math.max(DB_MIN, 20 * Math.log10(rms)) : DB_MIN;
}
