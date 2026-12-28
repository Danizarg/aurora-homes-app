import { useCallback, useEffect, useRef, useState } from "react";
import { t } from "../i18n/native";
import { useDiscovery } from "../store/discovery";
import { planTurn } from "./brain";
import { executeActions } from "./execute";
import { currentFormat } from "../i18n/useFormat";
import { nextQuestion, type Option } from "./questions";
import { describeResults, waitForSearch } from "./summary";
import { isOnlyName, withoutName } from "./names";
import { tts } from "../voice/tts";
import { useSpeechToText } from "../voice/useSpeechToText";

export type SuzaState = "idle" | "listening" | "thinking" | "speaking";

interface SendOptions {
  /** It came through voice mode. */
  spoken?: boolean;
  /** One of her answer buttons: `text` is its English command, this is what the button said. */
  tapped?: string;
}

/** Her words are held until her voice starts, but never longer than this. */
const SHOW_BY_MS = 6000;

/**
 * The conversation loop: a message in (typed or spoken) → plan → execute
 * actions → reply (spoken when voice is on) → optional follow-up question.
 *
 * Voice mode is the person's to open, with one tap. Until they mute or close it
 * she then hears turn after turn, resting only while she thinks or speaks. She
 * never opens the microphone by herself, not even after she asks a question.
 *
 * Guided mode (store `guided`, set by the intro): Zouza leads. She asks the
 * next useful question herself (answered by voice, tap or typing), and when
 * nothing is left to ask she waits for the search to settle and tells you
 * what she found. Closing the panel or interrupting her ends guided mode.
 */
export function useSuza() {
  const voice = useSpeechToText();
  const [activity, setActivity] = useState<"idle" | "thinking" | "speaking">("idle");
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const voiceRef = useRef(voice);
  useEffect(() => {
    voiceRef.current = voice;
  });
  /** Where spoken answers go when someone other than the planner is asking the questions. */
  const answerTo = useRef<((heard: string) => void | Promise<void>) | null>(null);

  const owner = useRef(Symbol("suza"));
  const speakEnabled = useDiscovery((s) => s.voice.speak);

  const state: SuzaState =
    activity !== "idle"
      ? activity
      : voice.phase === "listening" || voice.phase === "hearing"
        ? "listening"
        : voice.phase === "thinking"
          ? "thinking"
          : "idle";

  // The microphone closes itself with the screen (see useVoiceSession); this is her voice.
  useEffect(() => {
    const mine = owner.current;
    return () => void tts.stopOwned(mine);
  }, []);

  const sendRef = useRef<(text: string, how?: SendOptions) => Promise<void>>(async () => {});
  const finishGuideRef = useRef<() => Promise<void>>(async () => {});

  /** Say a line; when she has finished speaking (or straight away when muted), run `after`. */
  const say = useCallback((text: string, options?: Option[], after?: () => void, onShown?: () => void) => {
    let shown = false;
    let fallback: ReturnType<typeof setTimeout> | undefined;
    // The words appear as she starts to say them, not while the audio is still loading.
    const show = () => {
      if (shown) return;
      shown = true;
      clearTimeout(fallback);
      useDiscovery.getState().pushMessage({ role: "suza", text, options });
      onShown?.();
    };
    if (!useDiscovery.getState().voice.speak) {
      show();
      after?.();
      return;
    }
    setActivity("thinking");
    fallback = setTimeout(show, SHOW_BY_MS);
    const finish = () => {
      show();
      setActivity("idle");
      after?.();
    };
    void tts.speak(text, {
      owner: owner.current,
      onStart: () => {
        show();
        setActivity("speaking");
      },
      onDone: finish,
      onError: finish,
    });
  }, []);

  /** One spoken turn: to whoever is asking, or to the planner. */
  const hear = useCallback(async (heard: string) => {
    const answer = answerTo.current;
    if (!answer) return sendRef.current(heard, { spoken: true });
    // Her name alone is not an answer to anything.
    if (isOnlyName(heard)) return;
    setError(null);
    useDiscovery.getState().pushMessage({ role: "user", text: heard });
    await answer(withoutName(heard));
  }, []);

  /** Open voice mode and hand every spoken answer to `onAnswer` instead of the planner. */
  const listenFor = useCallback(
    async (onAnswer: (heard: string) => void | Promise<void>) => {
      if (!voiceRef.current.available) return;
      setError(null);
      answerTo.current = onAnswer;
      await tts.stop();
      await voiceRef.current.open(hear);
    },
    [hear]
  );

  /** Ask a question out loud. The answer comes by tap, typing or voice mode, if it is open; she never opens it herself. */
  const ask = useCallback(
    (text: string, options: Option[] | undefined, onShown?: () => void) => {
      say(text, options, undefined, onShown);
    },
    [say]
  );

  const send = useCallback(
    async (text: string, { spoken, tapped }: SendOptions = {}) => {
      const trimmed = text.trim();
      if (!trimmed || busy.current) return;
      busy.current = true;
      // Typed or tapped: whatever was being said at the same time was not the answer.
      if (!spoken) voiceRef.current.drop();
      voiceRef.current.hold(true);
      const guided = useDiscovery.getState().guided;
      setError(null);
      await tts.stop();
      const store = useDiscovery.getState();
      store.pushMessage({ role: "user", text: tapped ?? trimmed });
      setActivity("thinking");
      try {
        const result = store.result;
        const context = {
          intent: store.intent,
          criteria: store.criteria,
          asked: store.asked,
          showAll: store.showAll,
          userLocationLabel: store.userLocationLabel,
          resultCount: result ? result.items.length : null,
          selectedListingId: store.selectedListingId,
          resultIds: result ? result.items.slice(0, 5).map((i) => i.listing.id) : [],
        };
        const plan = await planTurn(withoutName(trimmed), context, tapped !== undefined);
        executeActions(plan.actions);
        let reply = plan.reply;
        if (plan.question) {
          useDiscovery.getState().markAsked(plan.question.key);
          if (!reply.includes(plan.question.text)) reply = `${reply} ${plan.question.text}`.trim();
        }
        const leaving = plan.actions.some((a) => a.type === "openUpload" || a.type === "openListing" || a.type === "showSaved");
        let after: (() => void) | undefined;
        if (!plan.question && !leaving && guided) after = () => void finishGuideRef.current();
        // Opening a listing or the saved list ends the guided search; opening the listing builder hands the guide over to it.
        else if (leaving && !plan.actions.some((a) => a.type === "openUpload")) useDiscovery.getState().setGuided(false);
        say(reply, plan.question?.options, after);
      } catch {
        setError(t("voice.error.plan"));
        setActivity("idle");
      } finally {
        busy.current = false;
        voiceRef.current.hold(false);
      }
    },
    [say]
  );

  /** Open voice mode: every spoken turn goes to the planner. */
  const startListening = useCallback(async () => {
    setError(null);
    answerTo.current = null;
    await tts.stop();
    await voiceRef.current.open(hear);
  }, [hear]);

  /** "Done": what is being said still counts, then voice mode closes. */
  const stopListening = useCallback(() => voiceRef.current.finish(), []);

  /** Close voice mode; the microphone is off at once. */
  const closeVoice = useCallback(() => voiceRef.current.close(), []);

  /** The end of a guided search: wait for results, then say what she found. */
  const finishGuide = useCallback(async () => {
    setActivity("thinking");
    voiceRef.current.hold(true);
    await waitForSearch(() => useDiscovery.getState().searching).finally(() => voiceRef.current.hold(false));
    const store = useDiscovery.getState();
    if (!store.guided) return setActivity("idle");
    const { text, empty } = describeResults(store.result, store.criteria.target?.label, t, currentFormat());
    if (empty) {
      // Not done yet: offer the ways forward.
      say(text, [{ label: t("say.widen"), value: "show me everything around here" }, { label: t("say.elsewhere"), value: "I want to look somewhere else" }]);
      return;
    }
    store.setGuided(false);
    say(text);
  }, [say]);
  useEffect(() => {
    sendRef.current = send;
    finishGuideRef.current = finishGuide;
  });

  /** Start (or resume) the guided journey on the map: ask the next useful question, or summarise. */
  const guide = useCallback(async () => {
    const store = useDiscovery.getState();
    if (!store.guided) return;
    const q = nextQuestion(store.intent, store.criteria, store.asked, store.showAll, t, currentFormat().price);
    if (!q) return finishGuide();
    store.markAsked(q.key);
    const lead = store.criteria.target ? t("say.findPlaceAround", { place: store.criteria.target.label.split(",")[0] }) : t("say.findPlace");
    say(`${lead} ${q.text}`, q.options);
  }, [say, finishGuide]);

  /** Stop her talking and forget the turn in hand. Voice mode, if open, stays open and listens again. */
  const interrupt = useCallback(async () => {
    voiceRef.current.drop();
    setActivity("idle");
    await tts.stop();
  }, []);

  /** Interrupt and leave guided mode: the person has taken over. */
  const endGuide = useCallback(async () => {
    useDiscovery.getState().setGuided(false);
    await interrupt();
  }, [interrupt]);

  const greet = useCallback(
    (text: string, options?: Option[], onShown?: () => void) => {
      const store = useDiscovery.getState();
      const last = store.messages[store.messages.length - 1];
      if (last?.role === "suza" && last.text === text) return onShown?.();
      say(text, options, undefined, onShown);
    },
    [say]
  );

  return {
    state,
    error: error ?? (voice.available ? voice.error : null),
    partial: voice.partial,
    voiceInputAvailable: voice.available,
    voiceInputHint: voice.error,
    /** For VoiceControls: the live level, mute and close. */
    voice,
    speakEnabled,
    send,
    ask,
    listenFor,
    startListening,
    stopListening,
    closeVoice,
    interrupt,
    endGuide,
    guide,
    greet,
  };
}
