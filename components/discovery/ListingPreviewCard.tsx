import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { colors, motion, radius, shadow, spacing, typography } from "../../constants/theme";
import { PressableScale } from "../ui/PressableScale";
import { HeartButton } from "../listings/ListingCard";
import { formatDistance } from "../../lib/geo/nearby";
import { useFormat } from "../../lib/i18n/useFormat";
import type { ScoredListing } from "../../types/search";
import { useLocale, useT } from "../../lib/i18n/native";
import { SurroundingChecks } from "./SurroundingChecks";

interface ListingPreviewCardProps {
  item: ScoredListing;
  saved: boolean;
  onToggleSave: (id: string) => void;
  onClose: () => void;
}

/** The card that slides up when a pin is tapped: photo, price, essentials, real distances, and a way into the full listing. */
export function ListingPreviewCard({ item, saved, onToggleSave, onClose }: ListingPreviewCardProps) {
  const t = useT();
  const { listing, distances, surroundings } = item;
  const format = useFormat();
  const { locale } = useLocale();
  const distanceBits = Object.entries(distances)
    .filter(([, km]) => typeof km === "number")
    .map(([kind, km]) => t(`near.${kind}`, { d: formatDistance(km as number, locale) }));
  if (distanceBits.length) distanceBits.push(t("distance.straightNote"));

  return (
    <Animated.View entering={FadeInDown.duration(motion.reveal)} exiting={FadeOutDown.duration(180)} style={styles.wrap}>
      <PressableScale pressedScale={0.985} style={styles.card} onPress={() => router.push(`/listing/${listing.id}`)}>
        <Image source={{ uri: listing.images[0]?.uri }} style={styles.image} contentFit="cover" transition={motion.image} />
        <View style={styles.body}>
          <View style={styles.row}>
            <Text style={styles.title} numberOfLines={1}>{format.headline(listing)}</Text>
          </View>
          <Text style={styles.meta} numberOfLines={1}>{listing.title}</Text>
          <Text style={styles.meta} numberOfLines={1}>{format.specs(listing)}</Text>
          {distanceBits.length ? <Text style={styles.distance} numberOfLines={1}>{distanceBits.join(" · ")}</Text> : null}
          {surroundings ? <SurroundingChecks results={surroundings} compact /> : null}
          <Text style={styles.price}>
            <Text style={styles.priceAmount}>{format.listingPrice(listing)}</Text>
            {listing.mode === "buy" ? null : <Text style={styles.priceUnit}> {t("wiz.price.perMonth")}</Text>}
          </Text>
        </View>
        <View style={styles.actions}>
          <HeartButton saved={saved} onPress={() => onToggleSave(listing.id)} size={22} style={styles.heart} />
          <PressableScale pressedScale={0.9} onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("map.close")} style={styles.close}>
            <Ionicons name="close" size={18} color={colors.text} />
          </PressableScale>
        </View>
      </PressableScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: spacing.md, right: spacing.md },
  card: { flexDirection: "row", backgroundColor: colors.white, borderRadius: radius.lg, padding: spacing.sm + 2, ...shadow.card },
  image: { width: 108, height: 108, borderRadius: radius.md, backgroundColor: colors.bgSecondary },
  body: { flex: 1, paddingStart: spacing.md, paddingEnd: spacing.sm, justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { ...typography.bodyBold, color: colors.text, flex: 1 },
  meta: { ...typography.micro, fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  distance: { ...typography.micro, color: colors.primaryDark, marginTop: 4 },
  price: { marginTop: 6 },
  priceAmount: { ...typography.smallBold, fontSize: 15, color: colors.text },
  priceUnit: { ...typography.small, color: colors.text },
  actions: { justifyContent: "space-between", alignItems: "center", paddingVertical: 2 },
  /** In the column above the close button, not floating over a photo as on the cards. */
  heart: { position: "relative", top: 0, end: 0 },
  close: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.bgSecondary, alignItems: "center", justifyContent: "center" },
});
