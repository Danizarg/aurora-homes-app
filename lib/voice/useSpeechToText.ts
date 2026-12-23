import { useCallback, useEffect, useRef, useState } from "react";
import { ensureAiConsent } from "../ai/consent";
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import { File } from "expo-file-system";
import { tts } from "./tts";
import { suzaEndpointReady, suzaUrl } from "../suza/api";
import type { ListenOptions, SpeechToText, SttStatus } from "./types";

/**
 * Native speech-to-text in Expo Go: record with expo-audio, then send the
 * clip to zouza.ai/api/suza/transcribe, which holds the
 * speech provider key; the app never does.
 *
 * `available` is decided by asking the server (GET → { ok }), so the mic is
 * only offered when it will actually work. Recording is manual: it starts
 * when the person taps the mic and ends when they tap it again. Nothing
 * listens for silence or starts by itself.
 */
/** Only a safety net for a mic someone forgot about: the clip is sent as it is. */
const MAX_TURN_MS = 60_000;
const HEARD_NOTHING = "I didn't hear anything. Tap the mic and try again.";

export function useSpeechToText(): SpeechToText {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [status, setStatus] = useState<SttStatus>("requesting");
  const [error, setError] = useState<string | null>(null);
  const [available, setAvailable] = useState(false);
  const partial = ""; // no live partials from a server round-trip
  const cancelled = useRef(false);
  const listening = useRef(false);
  const limit = useRef<ReturnType<typeof setTimeout> | null>(null);
  const optionsRef = useRef<ListenOptions>({});
  const stopRef = useRef<() => Promise<string>>(async () => "");

  useEffect(() => {
    let alive = true;
    suzaEndpointReady("/api/suza/transcribe").then((ok) => {
      if (!alive) return;
      setAvailable(ok);
      setStatus(ok ? "idle" : "unavailable");
      setError(ok ? null : "Voice input isn't available right now. Typing works.");
    });
    return () => {
      alive = false;
    };
  }, []);

  const clearLimit = () => {
    if (limit.current) clearTimeout(limit.current);
    limit.current = null;
  };

  const start = useCallback(
    async (options: ListenOptions = {}) => {
      if (!available || listening.current) return;
      optionsRef.current = options;
      setError(null);
      setStatus("requesting");
      if (!(await ensureAiConsent())) {
        setError("Voice input is off because AI is switched off in Profile. Typing works.");
        setStatus("error");
        return;
      }
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setError("Microphone access was declined. You can allow it in Settings, or keep typing.");
        setStatus("error");
        return;
      }
      try {
        // Never record her own voice, and never let a line that is still loading cut the recording off.
        await tts.stop();
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        recorder.record();
        cancelled.current = false;
        listening.current = true;
        setStatus("listening");

        // The person ends the turn by tapping again. This only catches a mic that was left on.
        clearLimit();
        limit.current = setTimeout(() => {
          if (!listening.current) return;
          void stopRef.current().then((text) => options.onResult?.(text));
        }, MAX_TURN_MS);
      } catch {
        setError("Couldn't start recording on this device.");
        setStatus("error");
      }
    },
    [available, recorder]
  );

  const stop = useCallback(async () => {
    if (!listening.current) return "";
    listening.current = false;
    clearLimit();
    setStatus("transcribing");
    try {
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri || cancelled.current) {
        setStatus("idle");
        return "";
      }
      const url = suzaUrl("/api/suza/transcribe");
      const form = new FormData();
      // A real file object: the app's fetch refuses React Native's old { uri, name, type } shape.
      form.append("audio", new File(uri) as unknown as Blob);
      form.append("language", "en");
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25_000);
      try {
        const res = await fetch(url, { method: "POST", body: form, signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { text?: string };
        const text = (json.text ?? "").trim();
        if (!text) setError(HEARD_NOTHING);
        setStatus(text ? "idle" : "error");
        return text;
      } finally {
        clearTimeout(timer);
      }
    } catch (e) {
      console.warn("[suza voice input] transcription failed", e);
      setError("I couldn't reach the transcription service. Please type your message instead.");
      setStatus("error");
      return "";
    } finally {
      await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    }
  }, [recorder]);
  stopRef.current = stop;

  const cancel = useCallback(() => {
    cancelled.current = true;
    clearLimit();
    if (listening.current) {
      listening.current = false;
      recorder.stop().catch(() => {});
      setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    }
    setStatus(available ? "idle" : "unavailable");
  }, [recorder, available]);

  return { status, error, available, partial, start, stop, cancel };
}
