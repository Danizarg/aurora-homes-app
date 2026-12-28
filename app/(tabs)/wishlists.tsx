import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { colors, layout, motion, radius, spacing, typography } from "../../constants/theme";
import { EmptyState } from "../../components/ui/EmptyState";
import { PressableScale } from "../../components/ui/PressableScale";
import { Reveal } from "../../components/ui/Reveal";
import { getSavedListingIds } from "../../lib/storage/saved";
import { findListings } from "../../lib/listings/lookup";
import { useT } from "../../lib/i18n/native";
import { useFormat } from "../../lib/i18n/useFormat";
import type { Listing } from "../../types";

/** Airbnb Wishlists tab: large title, a grid of collage tiles, or the "Create your first wishlist" empty state. */
export default function WishlistsScreen() {
  const t = useT();
  const [saved, setSaved] = useState<Listing[]>([]);
  // Nothing is drawn under the title until the first read is back. Otherwise
  // "Create your first wishlist" flashes up before the saved homes replace it.
  const [loaded, setLoaded] = useState(false);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        try {
          setSaved(await findListings(await getSavedListingIds()));
        } finally {
          setLoaded(true);
        }
      })();
    }, [])
  );

  const empty = saved.length === 0;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{t("tab.saved")}</Text>

        {!loaded ? null : (
          <Reveal variant="fade">
            {empty ? (
              <EmptyState
                title={t("saved.first")}
                subtitle={t("saved.first.body")}
                actionLabel={t("app.exploring")}
                onAction={() => router.push("/(tabs)")}
              />
            ) : (
              <View style={styles.grid}>
                <WishlistTile title={t("saved.title")} count={saved.length} images={saved.map((l) => l.images[0]?.uri)} onPress={() => router.push("/wishlists/saved")} />
              </View>
            )}
          </Reveal>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function WishlistTile({ title, count, images, onPress }: { title: string; count: number; images: (string | undefined)[]; onPress: () => void }) {
  const format = useFormat();
  const tiles = [0, 1, 2, 3].map((i) => images[i]);
  return (
    <PressableScale pressedScale={0.97} accessibilityRole="button" onPress={onPress} style={styles.tile}>
      <View style={styles.collage}>
        {tiles.map((uri, i) => (
          <View key={i} style={styles.collageCell}>
            {uri ? <Image source={{ uri }} style={styles.collageImage} contentFit="cover" transition={motion.image} /> : <View style={[styles.collageImage, styles.collageEmpty]} />}
          </View>
        ))}
      </View>
      <Text style={styles.tileTitle}>{title}</Text>
      <Text style={styles.tileMeta}>{format.count("count.saved", count)}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.xxl + layout.tabBarHeight },
  title: { ...typography.display, color: colors.text, marginBottom: spacing.lg },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  tile: { width: "47.5%", marginBottom: spacing.lg },
  collage: {
    aspectRatio: 1, borderRadius: radius.lg, overflow: "hidden", flexDirection: "row", flexWrap: "wrap",
    backgroundColor: colors.white, borderWidth: 3, borderColor: colors.white, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4,
  },
  collageCell: { width: "50%", height: "50%", padding: 1 },
  collageImage: { width: "100%", height: "100%", borderRadius: 2 },
  collageEmpty: { backgroundColor: colors.bgSecondary },
  tileTitle: { ...typography.bodyBold, color: colors.text, marginTop: spacing.sm + 2 },
  tileMeta: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
});
