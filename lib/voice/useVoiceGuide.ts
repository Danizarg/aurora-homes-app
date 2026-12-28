import { useCallback, useEffect, useRef } from "react";
import { useDiscovery } from "../store/discovery";
import { withoutName } from "../suza/names";
import { tts } from "./tts";
import { useSpeechToText } from "./useSpeechToText";

/**
 * Zouza talking someone through a screen: `say(line, onAnswer?)` speaks the line and
 * remembers who gets the answer. Voice mode is theirs to open, with one tap (`listenAgain`);
 * from then on each answer goes to the current step's handler without another tap, until they
 * mute it, close it or leave the screen. She never opens the microphone by herself. Each new
 * `say` drops the previous turn, so stale answers never land on a later step, and between
 * questions the microphone rests. Inert when `enabled` is false.
 * `onStart` fires when the line starts playing (at once when spoken replies are off), so a screen
 * can show its text in step with the voice.
 *
 * Screens show `<VoiceControls voice={guide.voice} onOpen={guide.listenAgain} />`, which has
 * the live waves, mute and close.
 */
export function useVoiceGuide(enabled: boolean) {
  const voice = useSpeechToText();
  const voiceRef = useRef(voice);
  const owner = useRef(Symbol("guide"));
  const lastHandler = useRef<((heard: string) => void) | null>(null);

  useEffect(() => {
    voiceRef.current = voice;
  });

  const say = useCallback(
    (text: string, onAnswer?: (heard: string) => void, onStart?: () => void) => {
      if (!enabled) return;
      lastHandler.current = onAnswer ?? null;
      voiceRef.current.drop();
      // Nobody is waiting for an answer to this line, so nothing said now would go anywhere.
      voiceRef.current.hold(!onAnswer);
      if (useDiscovery.getState().voice.speak) void tts.speak(text, { owner: owner.current, onStart });
      else onStart?.();
    },
    [enabled]
  );

  /** Open voice mode (or unmute it) for the current step's answer, without repeating the line. */
  const listenAgain = useCallback(() => {
    if (!enabled || !lastHandler.current || !voiceRef.current.available) return;
    void tts.stop();
    void voiceRef.current.open((heard) => lastHandler.current?.(withoutName(heard)));
  }, [enabled]);

  /** "Done": what is being said still reaches the step's handler, then voice mode closes. */
  const finish = useCallback(() => voiceRef.current.finish(), []);

  const stop = useCallback(() => {
    lastHandler.current = null;
    void tts.stop();
    void voiceRef.current.close();
  }, []);

  // Closing the screen silences only this screen's line, not one the next screen has started.
  // The microphone closes itself with the screen (see useVoiceSession).
  useEffect(() => {
    const mine = owner.current;
    return () => void tts.stopOwned(mine);
  }, []);

  return {
    say,
    listenAgain,
    finish,
    stop,
    listening: voice.phase === "listening" || voice.phase === "hearing" || voice.phase === "starting",
    canListen: enabled && voice.available,
    /** For VoiceControls. */
    voice,
  };
}
