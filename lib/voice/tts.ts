import * as Speech from "expo-speech";
import { ensureAiConsent, hasAiConsent } from "../ai/consent";
import { Platform } from "react-native";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { Directory, File, Paths } from "expo-file-system";
import { fetch as expoFetch } from "expo/fetch";
import { suzaEndpointReady, suzaEndpointVersion, suzaUrl } from "../suza/api";
import { getLocale } from "../i18n/native";
import { setAudioUse } from "./audioMode";
import { speaks, speechTag } from "./languages";

/**
 * Zouza's voice.
 *
 * Preferred: the server's neural voice (zouza.ai/api/suza/speak) — a soft,
 * slightly echoing, spatial delivery synthesised on the server and sent to
 * the device as a short stereo clip. Used whenever the server reports it is
 * configured.
 *
 * Fallback: the device's own speech synthesis (expo-speech), which works in
 * Expo Go and on the web with no keys. Nothing here is prerecorded.
 *
 * Both speak the language chosen in the app; the lines come in already translated.
 */
export interface SpeakOptions {
  onStart?: () => void;
  onDone?: () => void;
  onError?: () => void;
  /** Who is speaking, so a screen that closes only silences its own line (see stopOwned). */
  owner?: symbol;
}

/** Device-synthesis delivery (see the fallback below). */
const DELIVERY = {
  rate: Platform.OS === "ios" ? 0.4 : 0.82,
  pitch: 0.9,
  volume: 0.8,
};

const chosenVoices = new Map<string, string | undefined>(); // per language, once looked up
let speaking = false;
let utterance = 0; // bumps on every speak/stop so stale callbacks can tell
let player: AudioPlayer | null = null;
let remoteBrokenUntil = 0; // after a failure: the device voice for a little while, then hers again
const RETRY_REMOTE_MS = 30_000;
let currentOwner: symbol | undefined;
let showPending: (() => void) | null = null; // onStart of a line that isn't audible yet

/** Told when she takes the floor and when she gives it back; the microphone is off in between. */
type SpeakingListener = (speaking: boolean) => void | Promise<void>;
const listeners = new Set<SpeakingListener>();
/** The microphone gets this long to stop before a line; a stuck one must not silence her. */
const MIC_OFF_MS = 1500;

/**
 * `speaking` covers the whole line, from the moment it is asked for (while the audio is still
 * loading) until its last word. Resolves once every listener has let go of the microphone.
 */
async function setSpeaking(value: boolean): Promise<void> {
  if (speaking !== value) {
    speaking = value;
    if (!value) clearTimeout(watchdog);
  }
  const waiting = Promise.all([...listeners].map(async (listener) => listener(value)));
  if (value) await Promise.race([waiting.catch(() => {}), new Promise((resolve) => setTimeout(resolve, MIC_OFF_MS))]);
}

let watchdog: ReturnType<typeof setTimeout> | undefined;
/** Slower than she ever speaks. */
const MS_PER_CHAR = 170;

/**
 * A line whose end is never reported (a phone call took the audio, a browser without voices)
 * would leave voice mode waiting for ever. After far longer than the line can take, it counts as over.
 */
function armWatchdog(id: number, ms: number, options: SpeakOptions) {
  clearTimeout(watchdog);
  watchdog = setTimeout(() => {
    if (id !== utterance) return;
    releasePlayer();
    void Speech.stop().catch(() => {});
    lineOver(id, options.onDone);
  }, ms);
}

/** The line has ended by itself: give the floor back, then tell whoever asked for it. */
function lineOver(id: number, then?: () => void) {
  if (id !== utterance) return;
  utterance++;
  void setSpeaking(false);
  then?.();
}

/** Voices that are men, across the platforms and languages we ship. */
const MEN = /\b(david|mark|george|james|richard|guy|christopher|eric|brandon|jason|davis|andrew|brian|roger|alex|daniel|tom|aaron|arthur|gordon|oliver|reed|rishi|ryan|liam|william|thomas|markus|martin|stefan|yannick|conrad|jorge|diego|juan|pablo|carlos|raul|alvaro|enrique|luca|cosimo|nicolas|paul|henri|xander|maged|yuri|dmitri|pavel)\b/;

/** The best voice on this device for the language, or undefined to let the system choose one. */
async function pickVoice(locale: string): Promise<string | undefined> {
  if (chosenVoices.has(locale)) return chosenVoices.get(locale);
  let chosen: string | undefined;
  try {
    const voices = (await Speech.getAvailableVoicesAsync()).filter((v) => speaks(v.language, locale));
    const score = (v: Speech.Voice) => {
      let s = 0;
      const name = (v.name ?? "").toLowerCase();
      const id = (v.identifier ?? "").toLowerCase();
      if (v.quality === Speech.VoiceQuality.Enhanced) s += 14;
      if (id.includes("premium")) s += 12;
      if (id.includes("enhanced")) s += 8;
      if (/samantha|ava|zoe|allison|serena|kate|moira|karen|nicky|siri/.test(name)) s += 4;
      if (/ava|serena|moira|fiona|sonia|libby/.test(name)) s += 3;
      if (/google uk english female|google us english|microsoft (aria|jenny|sonia|libby)/.test(name)) s += 6;
      // Zouza is written as a woman. On a machine whose only voices are the old Windows
      // ones nothing above matches, every candidate ties on zero, and the tie goes to
      // whichever the platform happens to list first — which is Microsoft David.
      if (/\bmale\b/.test(name)) s -= 25;
      if (MEN.test(name)) s -= 25;
      if (/\b(zira|hazel|heera|catherine|susan|linda|eva|aria|jenny|michelle|emma|elizabeth|monica|nancy|sara)\b/.test(name)) s += 3;
      if (v.language?.toLowerCase() === speechTag(locale).toLowerCase()) s += 1;
      if (/compact|eloquence|fred|zarvox|whisper|bad news|bells|bubbles|cellos|trinoids|organ|boing|junior|ralph|albert/.test(name)) s -= 20;
      return s;
    };
    chosen = [...voices].sort((a, b) => score(b) - score(a))[0]?.identifier;
  } catch {
    // the system's own choice for the language
  }
  chosenVoices.set(locale, chosen);
  return chosen;
}

function revealPending() {
  const show = showPending;
  showPending = null;
  show?.();
}

function releasePlayer() {
  const p = player;
  player = null;
  if (!p) return;
  try {
    p.pause();
  } catch {
    // already stopped
  }
  try {
    p.remove();
  } catch {
    // already released
  }
}

/** Ask the server for the clip and play it. Resolves true if it played (or started playing). */
async function speakRemotely(text: string, id: number, options: SpeakOptions): Promise<boolean> {
  let source: string;
  try {
    source = await fetchClip(text);
  } catch (e) {
    console.warn("[suza voice] could not fetch the clip; using the device voice", e);
    return false;
  }
  if (id !== utterance) return true; // interrupted while synthesising: nothing to play, nothing to fall back to
  const clipId = clipName(text);

  try {
    releasePlayer();
    // Never `downloadFirst`: expo-audio then creates the player empty and swaps
    // the clip in later, and on iOS a play() asked of an empty player is lost
    // in that swap, so the clip sat loaded and silent until the guard fired.
    const p = createAudioPlayer({ uri: source }, { updateInterval: 150 });
    player = p;
    return await new Promise<boolean>((resolve) => {
      let started = false;
      let playedOnceLoaded = false;
      let settled = false;
      const settle = (ok: boolean) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };
      // If nothing is audible within this long, give the line to the device voice instead.
      const guard = setTimeout(() => {
        if (started || id !== utterance) return;
        console.warn(`[suza voice] clip ${clipId} never started playing (source ${source}); using the device voice`);
        releasePlayer();
        settle(false);
      }, 9_000);
      p.addListener("playbackStatusUpdate", (status) => {
        if (id !== utterance) {
          clearTimeout(guard);
          return settle(true);
        }
        // The play() below may run before the clip is loaded and be dropped; this
        // one is asked once the clip reports loaded, which is the one that sticks.
        if (status.isLoaded && !status.playing && !started && !playedOnceLoaded) {
          playedOnceLoaded = true;
          try {
            p.play();
          } catch (e) {
            console.warn(`[suza voice] play() failed for clip ${clipId}; using the device voice`, e);
            clearTimeout(guard);
            releasePlayer();
            settle(false);
          }
        }
        if (status.playing && !started) {
          started = true;
          clearTimeout(guard);
          settle(true);
          options.onStart?.();
        }
        if (status.didJustFinish) {
          clearTimeout(guard);
          releasePlayer();
          settle(true);
          lineOver(id, options.onDone);
        }
      });
      // Some platforms report loaded before the listener is attached; a play() call is harmless then.
      try {
        p.play();
      } catch {
        // the listener asks again once loaded
      }
    });
  } catch (e) {
    console.warn(`[suza voice] playback of clip ${clipId} failed; using the device voice`, e);
    releasePlayer();
    return false;
  }
}

/** Phones keep fetched clips here; a line said twice is fetched once. */
const CLIP_DIR = "suza-voice";
/** Any real clip is far larger than this; an error body posing as a clip is not. */
const MIN_CLIP_BYTES = 4096;

/** A short, stable file name for a line in her current voice (two FNV-1a passes). */
function clipName(text: string): string {
  const hash = (seed: number) => {
    let h = seed;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return (h >>> 0).toString(16).padStart(8, "0");
  };
  // The same words can sound different in another language ("Madrid?"). English keeps its old names.
  const language = getLocale() === "en" ? "" : `${getLocale()}-`;
  return `${language}${suzaEndpointVersion("/api/suza/speak")}-${hash(2166136261)}${hash(1540483477)}-${text.length}`;
}

// A clip being fetched (by prefetch or speak) is shared, so a half-written file is never played.
const fetching = new Map<string, Promise<string>>();
/** The web has no files: clips live as object URLs for as long as the page does. */
const webClips = new Map<string, string>();

/** The clip for a line, as an address the player can open. */
function fetchClip(text: string): Promise<string> {
  const name = clipName(text);
  const running = fetching.get(name);
  if (running) return running;
  const job = downloadClip(name, text).finally(() => fetching.delete(name));
  fetching.set(name, job);
  return job;
}

async function downloadClip(name: string, text: string): Promise<string> {
  let file: File | null = null;
  if (Platform.OS === "web") {
    const held = webClips.get(name);
    if (held) return held;
  } else {
    const dir = new Directory(Paths.cache, CLIP_DIR);
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    file = new File(dir, `${name}.wav`);
    if (file.exists && (file.size ?? 0) >= MIN_CLIP_BYTES) return file.uri;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    // The line goes in the body, so what she says never ends up in an address or a server log.
    const res = await expoFetch(suzaUrl("/api/suza/speak"), {
      method: "POST",
      headers: { "content-type": "application/json", accept: "audio/wav" },
      // `language` tells the voice which language the line is in. A server that doesn't know it ignores it.
      body: JSON.stringify({ text, language: getLocale() }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    const isWav = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === "RIFF";
    if (bytes.length < MIN_CLIP_BYTES || !isWav) throw new Error(`the server answered with ${bytes.length} bytes, not a clip`);
    if (!file) {
      const url = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
      webClips.set(name, url);
      return url;
    }
    file.create({ overwrite: true });
    await file.write(bytes);
    return file.uri;
  } finally {
    clearTimeout(timer);
  }
}

function speakOnDevice(text: string, voice: string | undefined, id: number, options: SpeakOptions) {
  Speech.speak(text, {
    voice,
    language: speechTag(getLocale()),
    rate: DELIVERY.rate,
    pitch: DELIVERY.pitch,
    volume: DELIVERY.volume,
    onStart: () => {
      if (id === utterance) options.onStart?.();
    },
    onDone: () => lineOver(id, options.onDone),
    onStopped: () => lineOver(id, options.onDone),
    onError: () => lineOver(id, options.onError),
  });
}

export const tts = {
  async speak(text: string, options: SpeakOptions = {}) {
    const trimmed = text.trim();
    if (!trimmed) return;
    // This line owns the floor from here on: any later speak() or stop() makes `id` stale.
    const id = ++utterance;
    const wasSpeaking = speaking;
    releasePlayer();
    revealPending();
    currentOwner = options.owner;
    const { onStart } = options;
    showPending = onStart ?? null;
    options = {
      ...options,
      onStart: () => {
        showPending = null;
        armWatchdog(id, 8_000 + trimmed.length * MS_PER_CHAR, options);
        onStart?.();
      },
    };
    armWatchdog(id, 60_000 + trimmed.length * MS_PER_CHAR, options);
    // In this order: the microphone stops, the previous line stops, then the phone switches to
    // playback. Switching first would cut a recording off, and playing first would be too quiet.
    await setSpeaking(true);
    if (wasSpeaking) await Speech.stop().catch(() => {});
    if (id !== utterance) return;
    await setAudioUse("play").catch(() => {});

    if (Date.now() >= remoteBrokenUntil && (await suzaEndpointReady("/api/suza/speak")) && (await ensureAiConsent())) {
      if (id !== utterance) return;
      const ok = await speakRemotely(trimmed, id, options);
      if (ok || id !== utterance) return;
      remoteBrokenUntil = Date.now() + RETRY_REMOTE_MS; // fall through to the device voice
    }
    if (id !== utterance) return;
    const voice = await pickVoice(getLocale());
    if (id !== utterance) return;
    speakOnDevice(trimmed, voice, id, options);
  },
  async stop() {
    const id = ++utterance;
    const was = speaking;
    releasePlayer();
    // A line cut off before it was heard still shows its text.
    revealPending();
    if (!was) return;
    // The device voice first, so the microphone never opens on her last word.
    await Speech.stop().catch(() => {});
    // A line asked for in the meantime has the floor now.
    if (id === utterance) void setSpeaking(false);
  },
  /** For screens that are closing: a newer screen may already be talking. */
  async stopOwned(owner: symbol) {
    if (currentOwner === owner) await this.stop();
  },
  isSpeaking() {
    return speaking;
  },
  /** Called now and whenever she starts or stops; a promise returned for "starts" is waited for. */
  onSpeaking(listener: SpeakingListener): () => void {
    listeners.add(listener);
    void listener(speaking);
    return () => void listeners.delete(listener);
  },
  /**
   * Render and download a line ahead of time, without playing it, so a later speak(text) starts
   * almost at once (the server caches clips by text, the phone keeps the file). Best effort: any
   * failure just means that line is fetched when it is spoken, as before.
   */
  async prefetch(text: string) {
    const trimmed = text.trim();
    if (!trimmed || Date.now() < remoteBrokenUntil || Platform.OS === "web") return;
    try {
      // Fetching ahead never raises the question itself: it only runs once AI is already allowed.
      if (!(await hasAiConsent()) || !(await suzaEndpointReady("/api/suza/speak"))) return;
      await fetchClip(trimmed);
    } catch {
      // best effort
    }
  },
};
