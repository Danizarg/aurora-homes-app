import { useCallback, useState } from "react";
import { getLocale } from "../i18n/native";
import { speechTag } from "./languages";
import { VoiceError, type Mic } from "./session";
import type { SpeechToText } from "./types";
import { useVoiceSession } from "./useVoiceSession";
import { dbFromSamples } from "./vad";

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

function getRecognition(): (new () => Recognition) | null {
  const w = globalThis as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** The browser gets this long to hand over the last words after a turn has ended. */
const LAST_WORDS_MS = 2500;
/** A recogniser that ends sooner than this never really ran. */
const QUICK_END_MS = 1000;
const MAX_QUICK_ENDS = 4;

/**
 * The browser's microphone. Its own speech recognition (Chrome, Edge, Safari 14.1+) turns
 * sound into words; next to it an AnalyserNode reads the same microphone's level, which is
 * what ends a turn and moves the waves. The recogniser stops by itself after a while, so it
 * is started again for as long as the turn lasts, and the words so far are kept.
 */
function createBrowserMic(Ctor: new () => Recognition, onPartial: (text: string) => void, fail: (key: string) => void): Mic {
  let stream: MediaStream | null = null;
  let audio: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let samples = new Float32Array(1024);
  let rec: Recognition | null = null;
  let earlier = "";
  let current = "";
  let quickEnds = 0;

  const words = () => `${earlier} ${current}`.trim();

  function recognise() {
    const r = new Ctor();
    const startedAt = Date.now();
    r.lang = speechTag(getLocale());
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      if (rec !== r) return;
      quickEnds = 0;
      current = Array.from({ length: e.results.length }, (_, i) => e.results[i][0]?.transcript ?? "").join(" ").replace(/\s+/g, " ").trim();
      onPartial(words());
    };
    r.onerror = (e) => {
      if (rec !== r || e.error === "no-speech" || e.error === "aborted") return;
      if (e.error === "not-allowed" || e.error === "service-not-allowed") fail("voice.error.blocked");
      else if (e.error === "audio-capture") fail("voice.error.start");
      else quickEnds++;
    };
    r.onend = () => {
      if (rec !== r) return;
      earlier = words();
      current = "";
      quickEnds = Date.now() - startedAt < QUICK_END_MS ? quickEnds + 1 : 0;
      if (quickEnds >= MAX_QUICK_ENDS) {
        rec = null;
        return fail("voice.error.transcribe");
      }
      recognise();
    };
    rec = r;
    r.start();
  }

  function silence() {
    const r = rec;
    rec = null;
    r?.abort();
    for (const track of stream?.getTracks() ?? []) track.enabled = false;
    onPartial("");
  }

  return {
    async start() {
      earlier = current = "";
      quickEnds = 0;
      if (!stream || stream.getTracks().some((track) => track.readyState === "ended")) {
        if (!navigator.mediaDevices?.getUserMedia) throw new VoiceError("voice.error.start");
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        } catch (e) {
          throw new VoiceError((e as { name?: string })?.name === "NotAllowedError" ? "voice.error.blocked" : "voice.error.start");
        }
        void audio?.close().catch(() => {});
        audio = new AudioContext();
        analyser = audio.createAnalyser();
        analyser.fftSize = 2048;
        samples = new Float32Array(analyser.fftSize);
        audio.createMediaStreamSource(stream).connect(analyser);
      }
      for (const track of stream.getTracks()) track.enabled = true;
      if (audio?.state === "suspended") await audio.resume();
      recognise();
    },
    level() {
      if (!analyser || !rec) return null;
      analyser.getFloatTimeDomainData(samples);
      return dbFromSamples(samples);
    },
    async discard() {
      silence();
    },
    async finish() {
      const r = rec;
      rec = null; // from here on its end is this turn's end, not a reason to start again
      const spoken = new Promise<string>((resolve) => {
        if (!r) return resolve(words());
        const timer = setTimeout(() => resolve(words()), LAST_WORDS_MS);
        r.onresult = (e) => {
          current = Array.from({ length: e.results.length }, (_, i) => e.results[i][0]?.transcript ?? "").join(" ").replace(/\s+/g, " ").trim();
        };
        r.onend = () => {
          clearTimeout(timer);
          resolve(words());
        };
        r.stop();
      });
      // The recogniser reads the microphone by itself, so the level meter can rest at once.
      for (const track of stream?.getTracks() ?? []) track.enabled = false;
      return async () => {
        const text = await spoken;
        onPartial("");
        return text;
      };
    },
    async release() {
      for (const track of stream?.getTracks() ?? []) track.stop();
      stream = null;
      analyser = null;
      await audio?.close().catch(() => {});
      audio = null;
    },
  };
}

const ready = async () => null;

export function useSpeechToText(): SpeechToText {
  const Ctor = getRecognition();
  const [partial, setPartial] = useState("");
  const createMic = useCallback(
    (fail: (key: string) => void): Mic => {
      if (Ctor) return createBrowserMic(Ctor, setPartial, fail);
      const none = async () => {
        throw new VoiceError("voice.error.browser");
      };
      return { start: none, level: () => null, discard: async () => {}, finish: async () => async () => "", release: async () => {} };
    },
    [Ctor]
  );
  return useVoiceSession({ available: !!Ctor, unavailable: Ctor ? null : "voice.error.browser", partial, createMic, prepare: ready });
}
