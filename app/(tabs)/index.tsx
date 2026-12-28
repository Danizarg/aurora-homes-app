import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Redirect, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { ZoomIn, ZoomOut } from "react-native-reanimated";
import { colors, layout, motion, spacing } from "../../constants/theme";
import { Reveal, nativeOnly } from "../../components/ui/Reveal";
import { DiscoveryMap } from "../../components/discovery/DiscoveryMap";
import { DiscoveryBar } from "../../components/discovery/DiscoveryBar";
import { DiscoveryFilters, countActiveCriteria } from "../../components/discovery/DiscoveryFilters";
import { IntentSheet } from "../../components/discovery/IntentSheet";
import { ListingPreviewCard } from "../../components/discovery/ListingPreviewCard";
import { ResultsList } from "../../components/discovery/ResultsList";
import { SurroundingsSheet } from "../../components/discovery/SurroundingsSheet";
import { SuzaOrb } from "../../components/suza/SuzaOrb";
import { SuzaSheet } from "../../components/suza/SuzaSheet";
import { useDiscovery } from "../../lib/store/discovery";
import { useSearchSync } from "../../lib/search/useSearch";
import { useSuza } from "../../lib/suza/useSuza";
import { nearby } from "../../lib/geo/around";
import { getSavedListingIds, toggleSavedListing } from "../../lib/storage/saved";

/**
 * The home screen: a full-screen map of real listings (or the Airbnb-style
 * list), a floating destination bar, and Zouza's orb. Everything reads and
 * writes the one discovery store, so the map, the list, the filters and
 * Zouza can never disagree about what is being searched.
 */
export default function DiscoveryScreen() {
  const insets = useSafeAreaInsets();
  const hydrated = useDiscovery((s) => s.hydrated);
  const onboardingDone = useDiscovery((s) => s.onboardingDone);
  const replayIntro = useDiscovery((s) => s.voice.replayIntro);
  const viewMode = useDiscovery((s) => s.viewMode);
  const result = useDiscovery((s) => s.result);
  const searching = useDiscovery((s) => s.searching);
  const selectedId = useDiscovery((s) => s.selectedListingId);
  const select = useDiscovery((s) => s.select);
  const criteria = useDiscovery((s) => s.criteria);
  const clearFilters = useDiscovery((s) => s.clearFilters);

  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [intentOpen, setIntentOpen] = useState(false);
  const [aroundOpen, setAroundOpen] = useState(false);

  useSearchSync();
  const suza = useSuza();

  // Arriving from the intro in guided mode: open the panel and let her lead (next question, then results).
  const guideStarted = useRef(false);
  const suzaRef = useRef(suza);
  useEffect(() => {
    suzaRef.current = suza;
  });
  useEffect(() => {
    if (!hydrated || !onboardingDone || replayIntro || guideStarted.current) return;
    if (!useDiscovery.getState().guided) return;
    const timer = setTimeout(() => {
      guideStarted.current = true;
      setSheetOpen(true);
      void suzaRef.current.guide();
    }, 700);
    return () => clearTimeout(timer);
  }, [hydrated, onboardingDone, replayIntro]);

  const closeSheet = useCallback(() => {
    setSheetOpen(false);
    // Without the panel there would be no mute button on screen, so the microphone goes with it.
    void suza.closeVoice();
    if (useDiscovery.getState().guided) void suza.endGuide();
  }, [suza]);

  useFocusEffect(
    useCallback(() => {
      getSavedListingIds().then(setSavedIds);
    }, [])
  );

  const toggleSave = useCallback(async (id: string) => setSavedIds(await toggleSavedListing(id)), []);

  /** Ask again for the places that couldn't be looked up: same criteria, new search. */
  const retryChecks = useCallback(() => {
    nearby.retry();
    useDiscovery.getState().setCriteria({});
  }, []);

  // One array for as long as these results stand. A fresh array on every
  // render made the map rebuild its clusters each time her state changed.
  const listings = useMemo(() => (result?.items ?? []).map((i) => i.listing), [result]);

  if (!hydrated) return <View style={styles.screen} />;
  if (!onboardingDone || replayIntro) return <Redirect href="/intro" />;

  const selected = selectedId ? result?.items.find((i) => i.listing.id === selectedId) : undefined;
  const barTop = insets.top + spacing.sm;
  const bottomInset = layout.tabBarHeight + spacing.md;

  return (
    <View style={styles.screen}>
      {/* Map and list fade in as they take each other's place, rather than cutting. */}
      {viewMode === "map" ? (
        <Reveal key="map" variant="fade" duration={motion.swap} style={StyleSheet.absoluteFill}>
          <DiscoveryMap listings={listings} />
        </Reveal>
      ) : (
        <Reveal key="list" variant="fade" duration={motion.swap} style={StyleSheet.absoluteFill}>
          <ResultsList result={result} searching={searching} savedIds={savedIds} onToggleSave={toggleSave} onClearFilters={clearFilters} onRetryChecks={retryChecks} topInset={barTop + 124} />
        </Reveal>
      )}

      <View style={[styles.barWrap, { top: barTop }]} pointerEvents="box-none">
        <DiscoveryBar filterCount={countActiveCriteria(criteria)} onOpenFilters={() => setFiltersOpen(true)} onOpenIntent={() => setIntentOpen(true)} onOpenSurroundings={() => setAroundOpen(true)} onRetryChecks={retryChecks} />
      </View>

      {viewMode === "map" && selected && !sheetOpen ? (
        <View style={[styles.preview, { bottom: bottomInset + 84 }]} pointerEvents="box-none">
          <ListingPreviewCard item={selected} saved={savedIds.includes(selected.listing.id)} onToggleSave={toggleSave} onClose={() => select(null)} />
        </View>
      ) : null}

      {/* The orb shrinks away as the sheet rises and grows back when it closes, instead of blinking out and in. */}
      {!sheetOpen ? (
        <Animated.View entering={nativeOnly(ZoomIn.duration(motion.quick))} exiting={nativeOnly(ZoomOut.duration(motion.quick))} style={[styles.orb, { bottom: bottomInset }]} pointerEvents="box-none">
          <SuzaOrb state={suza.state} onPress={() => setSheetOpen(true)} />
        </Animated.View>
      ) : null}

      <SuzaSheet suza={suza} open={sheetOpen} onClose={closeSheet} />
      <DiscoveryFilters visible={filtersOpen} onClose={() => setFiltersOpen(false)} />
      <SurroundingsSheet visible={aroundOpen} onClose={() => setAroundOpen(false)} />
      <IntentSheet visible={intentOpen} onClose={() => setIntentOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgSecondary },
  barWrap: { position: "absolute", left: 0, right: 0 },
  preview: { position: "absolute", left: 0, right: 0, minHeight: 140 },
  orb: { position: "absolute", left: 0, right: 0, alignItems: "center" },
});
