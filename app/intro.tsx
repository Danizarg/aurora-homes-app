import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import Animated, { FadeIn, FadeInDown, FadeOut, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Globe, type GlobePhase } from "../components/globe/Globe";
import { PressableScale } from "../components/ui/PressableScale";
import { ZMark } from "../components/brand/ZMark";
import { VoiceControls } from "../components/suza/VoiceControls";
import { brand, colors, motion, radius, spacing, typography } from "../constants/theme";
import { geocode, reverseGeocode, suggestPlaces } from "../lib/geo/geocode";
import { lookupCoords } from "../lib/geo/cities";
import { boundsAround } from "../lib/geo/bounds";
import { useDiscovery } from "../lib/store/discovery";
import { useSuza } from "../lib/suza/useSuza";
import { tts } from "../lib/voice/tts";
import { ensureAiConsent } from "../lib/ai/consent";
import { understand } from "../lib/suza/brain";
import { readsAsEnglish } from "../lib/suza/language";
import { parseUtterance } from "../lib/suza/parse";
import { Arrow, arrowIcon } from "../components/ui/Arrow";
import { getLocale, t as currentT, useT } from "../lib/i18n/native";
import { haptic } from "../lib/ui/haptics";
import type { Intent, RentalDuration, SearchTarget } from "../types/search";

const MARBELLA = lookupCoords("", "Marbella")!;
/** Where the globe goes for someone who skips the question instead of answering it. */
const DEFAULT_TARGET: SearchTarget = { label: "Marbella", point: MARBELLA, bounds: boundsAround(MARBELLA, 6), kind: "city", source: "local" };

const STARTERS = ["Marbella", "Málaga", "Barcelona", "Madrid", "Valencia"];
const cityOf = (label: string) => label.split(",")[0];

/** `say` is what a tap means to the planner; the texts are "intent.<intent>" and "intent.<intent>.body". */
const choices: { intent: Intent; icon: keyof typeof Ionicons.glyphMap; say: string }[] = [
  { intent: "buy", icon: "key-outline", say: "I want to buy a property" },
  { intent: "rent", icon: "home-outline", say: "I want to rent a property" },
  { intent: "stay", icon: "bed-outline", say: "I'm looking for a short stay" },
  { intent: "list", icon: "camera-outline", say: "I want to list my own property" },
];

type ListingChoice = { purpose: "sell" | "rent_out"; duration?: RentalDuration };
const listChoices: (ListingChoice & { key: string; say: string })[] = [
  { key: "intent.sell", purpose: "sell", say: "I want to sell my property" },
  { key: "intent.rentShort", purpose: "rent_out", duration: "short", say: "rent out my property short-term" },
  { key: "intent.rentSeasonal", purpose: "rent_out", duration: "seasonal", say: "rent out my property seasonally" },
  { key: "intent.rentLong", purpose: "rent_out", duration: "long", say: "rent out my property long-term" },
];

type Step = "earth" | "where" | "flying" | "intent" | "listing";

/**
 * First launch, in four beats: the whole planet turning in the dark; Zouza
 * asking out loud where in the world you're looking; your answer, typed,
 * tapped or spoken (or "use my location", if you'd rather); then one
 * continuous flight down to that place, where she asks what brings you.
 * Nothing asks for your location until you offer it. Skip is always a tap
 * away, and reduced-motion settings shorten everything.
 */
export default function IntroScreen() {
  const insets = useSafeAreaInsets();
  // The native splash is light and this screen is space-dark, so cutting
  // straight from one to the other flashes white on first launch. Open under a
  // sheet of the splash colour and dissolve it into the night.
  // The sheet is also unmounted on a plain timer, with no exit animation that
  // could hold it on screen: if the fade ever fails to run, the worst case is
  // the splash colour lasting a little longer, never a sheet stuck over the globe.
  const veil = useSharedValue(1);
  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.get() }));
  const [veiled, setVeiled] = useState(true);
  useEffect(() => {
    veil.set(withTiming(0, { duration: 450 }));
    const t = setTimeout(() => setVeiled(false), 600);
    return () => clearTimeout(t);
  }, [veil]);
  const suza = useSuza();
  const t = useT();
  const { hold } = suza.voice;
  const intentQuestion = useCallback((target: SearchTarget) => t("intro.say.intent", { place: cityOf(target.label) }), [t]);
  const intentOptions = useMemo(() => choices.map((c) => ({ label: t(`intent.${c.intent}`), value: c.say })), [t]);
  const listOptions = useMemo(() => listChoices.map((c) => ({ label: t(c.key), value: c.say })), [t]);
  const setIntent = useDiscovery((s) => s.setIntent);
  const setCriteria = useDiscovery((s) => s.setCriteria);
  const setTarget = useDiscovery((s) => s.setTarget);
  const setCamera = useDiscovery((s) => s.setCamera);
  const setUserLocation = useDiscovery((s) => s.setUserLocation);
  const setOnboardingDone = useDiscovery((s) => s.setOnboardingDone);
  const setVoice = useDiscovery((s) => s.setVoice);
  const clearConversation = useDiscovery((s) => s.clearConversation);
  const pushMessage = useDiscovery((s) => s.pushMessage);

  const [phase, setPhase] = useState<GlobePhase>("spin");
  const [step, setStep] = useState<Step>("earth");
  const [place, setPlace] = useState<SearchTarget | null>(null);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<SearchTarget[]>([]);
  const [resolving, setResolving] = useState(false);
  const [whereError, setWhereError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  /** Each question's panel rises as her voice starts, not before it. */
  const [whereShown, setWhereShown] = useState(false);
  const [questionShown, setQuestionShown] = useState(false);
  const asked = useRef(false);
  const greeted = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReducedMotion).catch(() => {});
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // Her first line is fetched while the planet turns, so she speaks as soon as the panel is due.
  useEffect(() => {
    void ensureAiConsent().then((allowed) => {
      if (allowed) void tts.prefetch(currentT("intro.say.where"));
    });
  }, []);

  // Beat one: the planet alone, long enough to read as a planet and not a loading screen.
  useEffect(() => {
    const timer = setTimeout(() => setStep((s) => (s === "earth" ? "where" : s)), reducedMotion ? 300 : 2600);
    timers.current.push(timer);
    return () => clearTimeout(timer);
  }, [reducedMotion]);

  // Beat two: she asks, out loud, and the question opens the conversation.
  useEffect(() => {
    if (step !== "where" || asked.current) return;
    asked.current = true;
    clearConversation();
    suza.greet(t("intro.say.where"), undefined, () => setWhereShown(true));
  }, [step, suza, clearConversation, t]);

  // Real places for whatever is being typed, a beat after the typing stops.
  useEffect(() => {
    const q = query.trim();
    if (step !== "where" || q.length < 2) return;
    let alive = true;
    const timer = setTimeout(() => {
      suggestPlaces(q, 4)
        .then((found) => alive && setSuggestions(found))
        .catch(() => {});
    }, 350);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, step]);

  /** Beat four: record the answer and start the flight. */
  const flyTo = useCallback(
    async (target: SearchTarget, spoken: string) => {
      hold(true); // nobody is asking anything during the flight
      await suza.interrupt();
      setSuggestions([]);
      setQuery("");
      setWhereError(null);
      setPlace(target);
      setStep("flying");
      pushMessage({ role: "user", text: spoken });
      useDiscovery.getState().markAsked("location");
      void tts.prefetch(intentQuestion(target)); // ready by the time the flight lands
      setPhase("focus");
      timers.current.push(setTimeout(() => setPhase("zoom"), reducedMotion ? 200 : 1200));
    },
    [hold, intentQuestion, pushMessage, reducedMotion, suza]
  );

  /** Beat three: turn whatever they said into a point on the globe. */
  const submitPlace = useCallback(
    async (text: string) => {
      const q = text.trim();
      if (!q || resolving) return;
      haptic.select();
      setResolving(true);
      setWhereError(null);
      try {
        const found = await geocode(q);
        const local = found ? null : lookupCoords("", q);
        const target = found ?? (local ? { label: q, point: local, bounds: boundsAround(local, 6), kind: "city", source: "local" as const } : null);
        if (!target) {
          setWhereError(t("intro.notFound", { place: q }));
          suza.greet(t("intro.say.notFound", { place: q }));
          return;
        }
        await flyTo(target, q);
      } finally {
        setResolving(false);
      }
    },
    [flyTo, resolving, suza, t]
  );

  /** The one place the location permission is ever asked for: because they tapped it. */
  const goToMyLocation = useCallback(async () => {
    haptic.select();
    setResolving(true);
    setWhereError(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setWhereError(t("intro.locationDenied"));
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low });
      const point = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      const named = await reverseGeocode(point);
      const label = named?.city ?? named?.country ?? t("intro.whereYouAre");
      setUserLocation(point, named?.city ?? null);
      await flyTo({ label, point, bounds: boundsAround(point, 6), kind: "city", source: "device" }, t("intro.nearMe", { place: label }));
    } catch {
      setWhereError(t("intro.locationFailed"));
    } finally {
      setResolving(false);
    }
  }, [flyTo, setUserLocation, t]);

  // One voice session runs through all the questions. Its answers go through this ref, so each one
  // reaches the question on screen now, with current state.
  const answer = useRef<(heard: string) => void | Promise<void>>(() => {});
  const openVoice = useCallback(() => void suza.listenFor((heard) => answer.current(heard)), [suza]);
  useEffect(() => hold(step === "earth" || step === "flying"), [hold, step]);

  const showIntent = useCallback(() => {
    setStep((s) => (s === "intent" || s === "listing" ? s : "intent"));
    if (greeted.current) return;
    greeted.current = true;
    void tts.prefetch(t("intro.say.listing"));
    suza.ask(
      intentQuestion(place ?? DEFAULT_TARGET),
      intentOptions,
      () => setQuestionShown(true)
    );
  }, [intentOptions, intentQuestion, place, suza, t]);

  function landOnMap(intent: Exclude<Intent, "list">) {
    const target = place ?? DEFAULT_TARGET;
    setIntent(intent);
    setCriteria({ intent });
    setTarget(target);
    // Land wide (country scale) so the map's own fly-in continues the shot.
    setCamera({ latitude: target.point.lat, longitude: target.point.lng, latitudeDelta: 6, longitudeDelta: 6 });
    setOnboardingDone(true);
    setVoice({ replayIntro: false });
    // She keeps leading on the map: next question, then what she found.
    useDiscovery.getState().setGuided(true);
    router.replace("/(tabs)");
  }

  // Refresh the spoken-answer handlers after every render so they always see current state.
  useEffect(() => {
    /** What they said to "rent, buy, stay, or sell / rent out?" In English the phone understands it itself. */
    const hearIntent = async (heard: string) => {
      let intent: Intent | undefined;
      let listing: Partial<ListingChoice> | undefined;
      if (readsAsEnglish(heard, getLocale())) ({ intent, listing } = parseUtterance(heard));
      else {
        const said = await understand(heard, null);
        intent = said.intent;
        listing = said;
      }
      if (!intent) return suza.ask(t("intro.say.intentAgain"), intentOptions);
      // "I want to sell my flat" / "rent it out long-term": no need to ask again.
      if (intent === "list" && listing?.purpose && (listing.purpose === "sell" || listing.duration)) return chooseListing({ purpose: listing.purpose, duration: listing.duration });
      return choose(intent);
    };

    /** What they said to "selling, or renting it out?" */
    const hearListing = async (heard: string) => {
      let said: Partial<ListingChoice> = {};
      if (readsAsEnglish(heard, getLocale())) {
        said.duration = /\b(short|holiday|vacation|nightly|weekly)/i.test(heard) ? "short" : /\bseason/i.test(heard) ? "seasonal" : /\b(long|year|permanent)/i.test(heard) ? "long" : undefined;
        said.purpose = /\b(sell|selling|sale)\b/i.test(heard) ? "sell" : /\b(rent|let|lease)/i.test(heard) || said.duration ? "rent_out" : undefined;
      } else said = await understand(heard, "list");
      if (!said.purpose) return suza.ask(t("intro.say.listingAgain"), listOptions);
      return chooseListing({ purpose: said.purpose, duration: said.duration ?? "long" });
    };

    /** A place, or a sentence with a place in it: "I'm looking in Marbella". */
    const hearPlace = async (heard: string) => {
      if (readsAsEnglish(heard, getLocale())) return submitPlace(parseUtterance(heard).locationQuery ?? heard);
      // One or two words are most likely the name itself; a longer sentence needs the planner.
      const target = heard.trim().split(/\s+/).length > 2 ? (await understand(heard, null)).target : undefined;
      return target ? flyTo(target, heard) : submitPlace(heard);
    };

    answer.current = (heard) => {
      if (step === "where") return hearPlace(heard);
      if (step === "intent") return hearIntent(heard);
      if (step === "listing") return hearListing(heard);
    };
  });

  async function choose(intent: Intent) {
    haptic.select();
    await suza.interrupt();
    if (intent === "list") {
      setIntent("list");
      setQuestionShown(false);
      setStep("listing");
      suza.ask(t("intro.say.listing"), listOptions, () => setQuestionShown(true));
      return;
    }
    landOnMap(intent);
  }

  async function chooseListing({ purpose, duration }: ListingChoice) {
    haptic.select();
    await suza.interrupt();
    setOnboardingDone(true);
    setVoice({ replayIntro: false });
    // The listing builder picks the guide up and talks them through it.
    useDiscovery.getState().setGuided(true);
    router.replace({ pathname: "/create-listing", params: { purpose, duration: duration ?? "", from: "intro" } });
  }

  async function skip() {
    haptic.select();
    await suza.interrupt();
    if (step === "earth" || step === "where" || step === "flying") {
      // No answer given, so the globe stops where it is and Marbella stands in.
      setSkipped(true);
      setPlace((p) => p ?? DEFAULT_TARGET);
      setPhase("done");
      showIntent();
      return;
    }
    // Skipping the question too: straight to the map, keeping whatever intent was chosen.
    const target = place ?? DEFAULT_TARGET;
    setTarget(target);
    const chosen = useDiscovery.getState().intent;
    setCriteria({ intent: chosen && chosen !== "list" ? chosen : undefined });
    setCamera({ latitude: target.point.lat, longitude: target.point.lng, latitudeDelta: 6, longitudeDelta: 6 });
    setOnboardingDone(true);
    setVoice({ replayIntro: false });
    router.replace("/(tabs)");
  }

  /** Dropping them as the query shrinks keeps stale suggestions from outliving it. */
  function onQueryChange(text: string) {
    setQuery(text);
    if (text.trim().length < 2) setSuggestions([]);
  }

  const chips: { key: string; label: string; onPress: () => void }[] = suggestions.length
    ? suggestions.map((s) => ({ key: `${s.label}-${s.point.lat}`, label: s.label, onPress: () => void flyTo(s, s.label) }))
    : STARTERS.map((name) => ({ key: name, label: name, onPress: () => void submitPlace(name) }));

  return (
    <View style={styles.screen}>
      <Globe target={place?.point ?? null} phase={phase} reducedMotion={reducedMotion} onArrived={showIntent} raised={(step === "where" && whereShown) || ((step === "intent" || step === "listing") && questionShown)} />

      {step === "flying" && place ? (
        <Animated.View entering={FadeIn.duration(500)} exiting={FadeOut.duration(300)} style={[styles.status, { bottom: insets.bottom + spacing.xl }]}>
          <Text style={styles.statusText}>{t("intro.flying", { place: place.label })}</Text>
        </Animated.View>
      ) : null}

      <PressableScale pressedScale={0.94} onPress={() => void skip()} style={[styles.skip, { top: insets.top + spacing.sm }]} hitSlop={8} accessibilityRole="button">
        <Text style={styles.skipText}>{t(step === "intent" || step === "listing" ? "intro.skip" : "intro.skipIntro")}</Text>
      </PressableScale>

      {step === "where" && whereShown ? (
        <Animated.View entering={FadeInDown.springify().damping(14).stiffness(140)} style={[styles.panel, { paddingBottom: insets.bottom + spacing.lg }]}>
          <View style={styles.greetingRow}>
            <View style={styles.orb}><ZMark size={18} color={colors.white} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.greetingTitle}>{t("intro.hello")}</Text>
              <Text style={styles.greetingBody}>{t("intro.where")}</Text>
            </View>
            {suza.state === "speaking" ? (
              <PressableScale pressedScale={0.9} onPress={() => void suza.interrupt()} style={styles.stop} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("voice.stopSpeaking")}>
                <Ionicons name="stop" size={14} color={colors.text} />
              </PressableScale>
            ) : null}
          </View>

          {/* The keyboard must never cover the answer, so the field and its chips ride above it. */}
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={0}>
            <View style={styles.inputRow}>
              <Ionicons name="search" size={18} color={colors.textSecondary} />
              <TextInput
                style={styles.input}
                value={query}
                onChangeText={onQueryChange}
                placeholder={t("intro.where.placeholder")}
                placeholderTextColor={colors.textSecondary}
                returnKeyType="go"
                autoCorrect={false}
                editable={!resolving}
                onSubmitEditing={() => void submitPlace(query)}
              />
              {query.trim() ? (
                <PressableScale pressedScale={0.92} haptics onPress={() => void submitPlace(query)} style={styles.go} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("intro.where.go")}>
                  <Ionicons name={arrowIcon("go")} size={16} color={colors.white} />
                </PressableScale>
              ) : null}
            </View>

            <View style={styles.chipRow}>
              {chips.map((chip) => (
                <PressableScale key={chip.key} pressedScale={0.96} haptics onPress={chip.onPress} style={styles.chip}>
                  <Text style={styles.chipText} numberOfLines={1}>{chip.label}</Text>
                </PressableScale>
              ))}
              <PressableScale pressedScale={0.96} haptics onPress={() => void goToMyLocation()} style={[styles.chip, styles.chipAccent]}>
                <Ionicons name="locate" size={14} color={colors.primary} />
                <Text style={[styles.chipText, styles.chipAccentText]}>{t("intro.useLocation")}</Text>
              </PressableScale>
            </View>

            {whereError ? (
              <View style={styles.errorRow} accessibilityRole="alert">
                <Ionicons name="alert-circle" size={14} color={colors.error} />
                <Text style={styles.error}>{whereError}</Text>
              </View>
            ) : null}

            <VoiceControls voice={suza.voice} onOpen={openVoice} onInterrupt={() => void suza.interrupt()} openLabel={t("voice.sayPlace")} style={styles.voiceRow} />
          </KeyboardAvoidingView>
        </Animated.View>
      ) : null}

      {(step === "intent" || step === "listing") && questionShown ? (
        <Animated.View entering={FadeInDown.springify().damping(14).stiffness(140)} style={[styles.panel, { paddingBottom: insets.bottom + spacing.lg }]}>
          <View style={styles.greetingRow}>
            <View style={styles.orb}><ZMark size={18} color={colors.white} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.greetingTitle}>{step === "listing" ? t("intro.yourPlace") : (place?.label ?? DEFAULT_TARGET.label)}</Text>
              <Text style={styles.greetingBody}>
                {step === "listing"
                  ? t("intro.yourPlace.body")
                  : skipped
                    ? t("intro.skipped")
                    : t("intro.why")}
              </Text>
            </View>
            {suza.state === "speaking" ? (
              <PressableScale pressedScale={0.9} onPress={() => void suza.interrupt()} style={styles.stop} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("voice.stopSpeaking")}>
                <Ionicons name="stop" size={14} color={colors.text} />
              </PressableScale>
            ) : null}
          </View>

          {step === "intent" ? (
            <View style={styles.choices}>
              {choices.map((c, i) => (
                <Animated.View key={c.intent} entering={FadeInDown.delay(80 + i * motion.stagger).duration(motion.reveal)}>
                  <PressableScale pressedScale={0.97} haptics onPress={() => void choose(c.intent)} style={styles.choice}>
                    <View style={styles.choiceIcon}><Ionicons name={c.icon} size={22} color={colors.text} /></View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.choiceTitle}>{t(`intent.${c.intent}`)}</Text>
                      <Text style={styles.choiceBody}>{t(`intent.${c.intent}.body`)}</Text>
                    </View>
                    <Arrow size={18} color={colors.textSecondary} />
                  </PressableScale>
                </Animated.View>
              ))}
            </View>
          ) : (
            <View style={styles.choices}>
              {listChoices.map((c, i) => (
                <Animated.View key={c.key} entering={FadeInDown.delay(60 + i * motion.stagger).duration(motion.reveal)}>
                  <PressableScale pressedScale={0.97} haptics onPress={() => void chooseListing(c)} style={styles.choice}>
                    <Text style={[styles.choiceTitle, { flex: 1 }]}>{t(c.key)}</Text>
                    <Arrow size={18} color={colors.textSecondary} />
                  </PressableScale>
                </Animated.View>
              ))}
            </View>
          )}

          <VoiceControls voice={suza.voice} onOpen={openVoice} onInterrupt={() => void suza.interrupt()} openLabel={t("voice.answer")} style={styles.voiceRow} />
        </Animated.View>
      ) : null}
      {veiled ? <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.veil, veilStyle]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: brand.space },
  /** Must match the expo-splash-screen backgroundColor in app.json. */
  veil: { backgroundColor: "#FAF9FC" },
  status: { position: "absolute", left: spacing.lg, right: spacing.lg, alignItems: "center" },
  statusText: { ...typography.bodyMedium, color: "rgba(255,255,255,0.9)", textAlign: "center" },
  skip: { position: "absolute", end: spacing.md, paddingVertical: 8, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: "rgba(255,255,255,0.14)" },
  skipText: { ...typography.smallBold, color: colors.white },
  panel: {
    position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: colors.white,
    borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: spacing.lg, paddingTop: spacing.lg,
  },
  greetingRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.md },
  orb: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  greetingTitle: { ...typography.h3, color: colors.text },
  greetingBody: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  stop: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.bgSecondary, alignItems: "center", justifyContent: "center" },
  inputRow: {
    flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: 10,
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bgSecondary,
  },
  input: { flex: 1, ...typography.body, color: colors.text, padding: 0 },
  go: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.md },
  chip: {
    flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "100%", paddingVertical: 8, paddingHorizontal: 14,
    borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white,
  },
  chipAccent: { borderColor: colors.primary },
  chipText: { ...typography.smallBold, color: colors.text, flexShrink: 1 },
  chipAccentText: { color: colors.primaryDark },
  errorRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: spacing.sm },
  error: { ...typography.micro, color: colors.error, flexShrink: 1 },
  choices: { gap: spacing.sm },
  choice: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  choiceIcon: { width: 42, height: 42, borderRadius: radius.sm, backgroundColor: colors.bgSecondary, alignItems: "center", justifyContent: "center" },
  choiceTitle: { ...typography.bodyBold, color: colors.text },
  choiceBody: { ...typography.micro, color: colors.textSecondary, marginTop: 2 },
  voiceRow: { marginTop: spacing.md },
});
