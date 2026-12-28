import { setAudioModeAsync } from "expo-audio";

/**
 * The phone's audio system is either playing or recording, and this is the one place that
 * switches it.
 *
 * On iOS the switch is not free. Allowing recording moves the app to "play and record",
 * where her voice comes out thinner and quieter; forbidding it stops any recording that is
 * running, at once. So the two are never mixed: the recording is ended first (see
 * VoiceSession.setSpeaking), then the mode changes, then she speaks, and only when she has
 * finished does it change back. Calls run in order, and asking for the mode already set does
 * nothing, because setting it again in the middle of a line can cut the line off.
 */
export type AudioUse = "play" | "record";

let current: AudioUse | null = null;
let queue: Promise<void> = Promise.resolve();

export function setAudioUse(use: AudioUse): Promise<void> {
  const change = queue.then(async () => {
    if (current === use) return;
    current = null; // unknown until the phone has agreed
    // playsInSilentMode: without it the ringer switch silences her.
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: use === "record" });
    current = use;
  });
  queue = change.catch(() => {});
  return change;
}
