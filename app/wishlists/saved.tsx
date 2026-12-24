import { useCallback, useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { colors, spacing, typography } from "../../constants/theme";
import { ScreenHeader } from "../../components/ui/ScreenHeader";
import { ListingCard } from "../../components/listings/ListingCard";
import { EmptyState } from "../../components/ui/EmptyState";
import { Reveal } from "../../components/ui/Reveal";
import { getSavedListingIds, toggleSavedListing } from "../../lib/storage/saved";
import { findListings } from "../../lib/listings/lookup";
import type { Listing } from "../../types";

export default function SavedHomesScreen() {
  const [listings, setListings] = useState<Listing[]>([]);
  // The count and the empty state wait for the first read, so neither
  // "0 homes" nor "Nothing saved yet" flashes up ahead of the saved homes.
  const [loaded, setLoaded] = useState(false);

  useFocusEffect(
    useCallback(() => {
      getSavedListingIds()
        .then(async (ids) => setListings(await findListings(ids)))
        .finally(() => setLoaded(true));
    }, [])
  );

  async function toggle(id: string) {
    const ids = await toggleSavedListing(id);
    setListings((all) => all.filter((l) => ids.includes(l.id)));
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader leading="back" border={false} />
      <FlatList
        data={listings}
        keyExtractor={(l) => l.id}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={{ marginBottom: spacing.lg }}>
            <Text style={styles.title}>Saved homes</Text>
            {loaded ? <Text style={styles.subtitle}>{listings.length} {listings.length === 1 ? "home" : "homes"}</Text> : null}
          </View>
        }
        renderItem={({ item, index }) => (
          <Reveal index={index}>
            <ListingCard listing={item} saved onToggleSave={toggle} />
          </Reveal>
        )}
        ListEmptyComponent={
          loaded ? (
            <EmptyState title="Nothing saved yet" subtitle="Tap the heart on any home to keep it here." actionLabel="Start exploring" onAction={() => router.push("/(tabs)")} />
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  title: { ...typography.display, color: colors.text },
  subtitle: { ...typography.small, color: colors.textSecondary, marginTop: spacing.xs },
});
