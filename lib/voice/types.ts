import type { SharedValue } from "react-native-reanimated";
import type { OnWords, VoicePhase } from "./session";

/** Voice mode as the screens see it. Opened once by the person; see session.ts for the rules. */
export interface SpeechToText {
  /** True when this platform and configuration can take voice input at all. */
  available: boolean;
  /** Voice mode is open (muted or not). */
  isOpen: boolean;
  muted: boolean;
  phase: VoicePhase;
  /** What went wrong, in words the person can act on. */
  error: string | null;
  /** Live partial transcript where the platform offers one. */
  partial: string;
  /** The live input level, 0..1, straight from the microphone. Drives the waves without re-rendering. */
  level: SharedValue<number>;
  /** Opens voice mode: `onWords` gets every turn until it closes. Only ever call this from a tap. */
  open: (onWords: OnWords) => Promise<boolean>;
  close: () => Promise<void>;
  /** "Done": passes on what is being said, then closes. */
  finish: () => Promise<void>;
  setMuted: (muted: boolean) => void;
  /** The microphone rests while nobody is waiting for an answer. */
  hold: (held: boolean) => void;
  /** Forget what is being said or transcribed for an earlier question. */
  drop: () => void;
}
