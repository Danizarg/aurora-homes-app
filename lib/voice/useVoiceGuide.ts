import { useCallback, useEffect, useRef } from "react";
import { useDiscovery } from "../store/discovery";
import { tts } from "./tts";
import { useSpeechToText } from "./useSpeechToText";

/**
 * Suza talking someone through a screen: `say(line, onAnswer?)` speaks the
 * line and remembers who gets the answer. She never listens by herself: the
 * person taps the mic (`listenAgain`) to start and taps again (`finish`) to
 * send what they said to the step's handler. Each new `say` cancels the
 * previous turn, so stale answers never land on a later step. Inert when
 * `enabled` is false.
 * `onStart` fires when the line starts playing (at once when spoken replies are off), so a screen
 * can show its text in step with the voice.
 */
export function useVoiceGuide(enabled: boolean) {
  const stt = useSpeechToText();
  const sttRef = useRef(stt);
  const turn = useRef(0);
  const owner = useRef(Symbol("guide"));
  const lastHandler = useRef<((heard: string) => void) | null>(null);

  useEffect(() => {
    sttRef.current = stt;
  });

  const say = useCallback(
    (text: string, onAnswer?: (heard: string) => void, onStart?: () => void) => {
      if (!enabled) return;
      ++turn.current;
      lastHandler.current = onAnswer ?? null;
      sttRef.current.cancel();
      if (useDiscovery.getState().voice.speak) void tts.speak(text, { owner: owner.current, onStart });
      else onStart?.();
    },
    [enabled]
  );

  /** Start listening for the current step's answer, without repeating the line. */
  const listenAgain = useCallback(() => {
    const handler = lastHandler.current;
    if (!enabled || !handler || !sttRef.current.available) return;
    void tts.stop();
    sttRef.current.cancel();
    const id = ++turn.current;
    void sttRef.current.start({
      // Only used when the mic is left on and the time limit ends it.
      onResult: (heard) => {
        if (id === turn.current && heard) handler(heard);
      },
    });
  }, [enabled]);

  /** The second tap: stop listening and pass what was said to the step's handler. */
  const finish = useCallback(async () => {
    const id = turn.current;
    const handler = lastHandler.current;
    const heard = await sttRef.current.stop();
    if (id === turn.current && heard && handler) handler(heard);
  }, []);

  const stop = useCallback(() => {
    turn.current++;
    lastHandler.current = null;
    void tts.stop();
    sttRef.current.cancel();
  }, []);

  // Closing the screen silences only this screen's line, not one the next screen has started.
  useEffect(
    () => () => {
      turn.current++;
      void tts.stopOwned(owner.current);
      sttRef.current.cancel();
    },
    []
  );

  return {
    say,
    listenAgain,
    finish,
    stop,
    listening: stt.status === "listening",
    canListen: enabled && stt.available,
  };
}
