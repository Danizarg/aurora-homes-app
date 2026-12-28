import { useCallback, useEffect, useState } from "react";
import { AudioModule, RecordingPresets, useAudioRecorder } from "expo-audio";
import { File } from "expo-file-system";
import { ensureAiConsent } from "../ai/consent";
import { getLocale } from "../i18n/native";
import { suzaEndpointReady, suzaUrl } from "../suza/api";
import { setAudioUse } from "./audioMode";
import { transcriptionLanguage } from "./languages";
import { VoiceError, type Mic } from "./session";
import type { SpeechToText } from "./types";
import { useVoiceSession } from "./useVoiceSession";

/**
 * Voice mode on the phone: expo-audio records and reports the input level, and each finished
 * turn is sent to zouza.ai/api/suza/transcribe, which holds the speech provider key; the app
 * never does.
 *
 * `available` is decided by asking the server (GET → { ok }), so the mic is only offered when
 * it will actually work. Nothing is recorded before the person opens voice mode, and every
 * recording is deleted from the phone as soon as it has been read.
 */

/** One voice, one channel: a quarter of the upload of the old stereo setting, with nothing lost for speech. */
const RECORDING = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64_000, isMeteringEnabled: true };
const TRANSCRIBE_TIMEOUT_MS = 25_000;

function removeFile(uri: string | null) {
  if (!uri) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // the system clears the cache folder in the end
  }
}

async function transcribe(uri: string): Promise<string> {
  const form = new FormData();
  // A real file object: the app's fetch refuses React Native's old { uri, name, type } shape.
  form.append("audio", new File(uri) as unknown as Blob);
  form.append("language", transcriptionLanguage(getLocale()));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TRANSCRIBE_TIMEOUT_MS);
  try {
    const res = await fetch(suzaUrl("/api/suza/transcribe"), { method: "POST", body: form, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return ((await res.json()) as { text?: string }).text ?? "";
  } catch (e) {
    console.warn("[voice input] transcription failed", e);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function prepare(): Promise<string | null> {
  if (!(await ensureAiConsent())) return "voice.error.consent";
  const permission = await AudioModule.requestRecordingPermissionsAsync();
  return permission.granted ? null : "voice.error.permission";
}

export function useSpeechToText(): SpeechToText {
  const recorder = useAudioRecorder(RECORDING);
  const [ready, setReady] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    void suzaEndpointReady("/api/suza/transcribe").then((ok) => alive && setReady(ok));
    return () => {
      alive = false;
    };
  }, []);

  const createMic = useCallback((): Mic => {
    /** Ends the recording and returns its file. */
    const end = async () => {
      await recorder.stop();
      return recorder.uri;
    };
    return {
      async start() {
        try {
          await setAudioUse("record");
          await recorder.prepareToRecordAsync();
          recorder.record();
        } catch (e) {
          console.warn("[voice input] could not start recording", e);
          throw new VoiceError("voice.error.start");
        }
      },
      level() {
        const status = recorder.getStatus();
        return status.isRecording ? (status.metering ?? null) : null;
      },
      async discard() {
        removeFile(await end());
      },
      async finish() {
        const uri = await end();
        return async () => {
          if (!uri) return "";
          try {
            return await transcribe(uri);
          } finally {
            removeFile(uri);
          }
        };
      },
      // Playback mode again, so the next thing heard is at full volume and the recording light goes out.
      release: () => setAudioUse("play"),
    };
  }, [recorder]);

  return useVoiceSession({
    available: ready === true,
    unavailable: ready === false ? "voice.error.unavailable" : null,
    partial: "", // no live partials from a server round-trip
    createMic,
    prepare,
  });
}
