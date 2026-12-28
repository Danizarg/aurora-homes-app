import { useCallback, useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import { useSharedValue, withTiming } from "react-native-reanimated";
import { useT } from "../i18n/native";
import { createVoiceSession, TICK_MS, type Mic, type VoiceSnapshot } from "./session";
import { tts } from "./tts";
import type { SpeechToText } from "./types";
import { levelFromDb } from "./vad";

const CLOSED: VoiceSnapshot = { open: false, muted: false, phase: "off", error: null };

interface Platform {
  available: boolean;
  /** Message key shown while voice input isn't available. */
  unavailable: string | null;
  partial: string;
  /** Called once; the result lives as long as the screen. `fail` ends the session with a message key. */
  createMic: (fail: (key: string) => void) => Mic;
  prepare: () => Promise<string | null>;
}

/**
 * Voice mode for one screen, on top of a platform's microphone. The microphone is let go
 * when the session closes, when the screen is left or covered by another one, and when the
 * app goes to the background; coming back never reopens it.
 */
export function useVoiceSession({ available, unavailable, partial, createMic, prepare }: Platform): SpeechToText {
  const t = useT();
  const level = useSharedValue(0);
  const [snapshot, setSnapshot] = useState(CLOSED);
  const [session] = useState(() => {
    const created = createVoiceSession({
      mic: createMic((key) => created.fail(key)),
      prepare,
      now: () => Date.now(),
      every: (ms, tick) => {
        const timer = setInterval(tick, ms);
        return () => clearInterval(timer);
      },
      onChange: setSnapshot,
      // One reading glides into the next, so the waves move with the voice and not in steps.
      onLevel: (db) => level.set(withTiming(levelFromDb(db), { duration: TICK_MS + 10 })),
    });
    return created;
  });

  // Whoever speaks, on whichever screen: her own voice is never recorded.
  useEffect(() => {
    const stop = tts.onSpeaking((speaking) => session.setSpeaking(speaking));
    return () => {
      stop();
      void session.close();
    };
  }, [session]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") session.background();
    });
    return () => sub.remove();
  }, [session]);

  useFocusEffect(useCallback(() => () => void session.close(), [session]));

  const errorKey = snapshot.error ?? (available ? null : unavailable);
  return useMemo(
    () => ({
      available,
      isOpen: snapshot.open,
      muted: snapshot.muted,
      phase: snapshot.phase,
      error: errorKey ? t(errorKey) : null,
      partial,
      level,
      open: (onWords) => (available ? session.open(onWords) : Promise.resolve(false)),
      close: session.close,
      finish: session.finish,
      setMuted: (muted) => void session.setMuted(muted),
      hold: session.hold,
      drop: session.drop,
    }),
    [available, snapshot, errorKey, t, partial, level, session]
  );
}
