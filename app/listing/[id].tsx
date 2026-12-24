import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { BlurView } from "expo-blur";
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { haptic } from "../../lib/ui/haptics";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, motion, radius, shadow, spacing, typography } from "../../constants/theme";
import { Button } from "../../components/ui/Button";
import { Divider } from "../../components/ui/Divider";
import { Collapsible } from "../../components/ui/Collapsible";
import { Avatar } from "../../components/ui/Avatar";
import { IconButton } from "../../components/ui/IconButton";
import { PropertyAgentPanel } from "../../components/ai/PropertyAgentPanel";
import { ListingMap } from "../../components/map/ListingMap";
import { NearbyPlaces } from "../../components/map/NearbyPlaces";
import { TravelSection } from "../../components/map/TravelSection";
import { BookingSheet } from "../../components/booking/BookingSheet";
import { coordsFor } from "../../lib/geo/cities";
import { openUrl, showOnMapUrl } from "../../lib/geo/travel";
import type { NearbyPlace } from "../../lib/geo/places";
import { bookingCopy, bookingKindFor } from "../../lib/booking/dates";
import { findListings } from "../../lib/listings/lookup";
import { ReportSheet } from "../../components/safety/ReportSheet";
import { useSession } from "../../lib/auth/session";
import { fetchThread, openConversation, sendMessage } from "../../lib/supabase/social";
import { isSupabaseConfigured } from "../../lib/supabase/client";
import { isUuid } from "../../lib/social/map";
import { getSavedListingIds, toggleSavedListing } from "../../lib/storage/saved";
import {
  formatDate,
  formatMoney,
  formatRating,
  isGuestFavourite,
  isSale,
  priceParts,
  propertyTypeLabel,
  reviewCountFor,
  specsLine,
} from "../../lib/listings/presentation";
import type { Listing } from "../../types";

type Amenity = { icon: keyof typeof Ionicons.glyphMap; label: string };

function amenitiesFor(listing: Listing): Amenity[] {
  const list: Amenity[] = [
    { icon: "bed-outline", label: `${listing.bedrooms} ${listing.bedrooms === 1 ? "bedroom" : "bedrooms"}` },
    { icon: "water-outline", label: `${listing.bathrooms} ${listing.bathrooms === 1 ? "bathroom" : "bathrooms"}` },
    { icon: "resize-outline", label: `${listing.size_m2} m² living space` },
    { icon: "wifi-outline", label: "Wifi" },
    { icon: "snow-outline", label: "Air conditioning" },
  ];
  if (listing.pool) list.push({ icon: "water", label: "Pool" });
  if (listing.sea_view) list.push({ icon: "sunny-outline", label: "Sea view" });
  if (listing.garage) list.push({ icon: "car-outline", label: "Free parking on premises" });
  if (listing.pets_allowed) list.push({ icon: "paw-outline", label: "Pets allowed" });
  if (listing.furnished) list.push({ icon: "cube-outline", label: "Fully furnished" });
  list.push({ icon: "tv-outline", label: "TV" }, { icon: "restaurant-outline", label: "Kitchen" });
  return list;
}

export default function ListingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // undefined while looking, null when there is no such home (or it is hidden from you).
  const [listing, setListing] = useState<Listing | null | undefined>(undefined);
  const [reportOpen, setReportOpen] = useState(false);
  const [messaging, setMessaging] = useState(false);
  const [messageError, setMessageError] = useState<string | null>(null);
  const session = useSession();
  const me = session.status === "signedIn" ? session.userId : null;
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [saved, setSaved] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [allAmenities, setAllAmenities] = useState(false);
  const [bookingOpen, setBookingOpen] = useState(false);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y);
  });
  const galleryHeight = Math.round(width * 0.92);
  // Pull down: the photo stretches and stays pinned (watery overscroll). Scroll up: it drifts at half speed.
  const heroStyle = useAnimatedStyle(() => {
    const y = scrollY.get();
    const scale = interpolate(y, [-galleryHeight, 0], [2, 1], Extrapolation.CLAMP);
    const translateY = y < 0 ? y / 2 : y * 0.45;
    return { transform: [{ translateY }, { scale }] };
  });
  // A white header with the title fades in once the photo has scrolled away.
  const headerStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.get(), [galleryHeight - 140, galleryHeight - 70], [0, 1], Extrapolation.CLAMP),
  }));
  const overlayStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.get(), [galleryHeight - 140, galleryHeight - 90], [1, 0], Extrapolation.CLAMP),
  }));
  const [nearby, setNearby] = useState<NearbyPlace[]>([]);
  const onPlaces = useCallback((places: NearbyPlace[]) => setNearby(places.slice(0, 12)), []);
  const center = useMemo(() => (listing ? coordsFor(listing) : null), [listing]);

  useEffect(() => {
    let alive = true;
    findListings([id])
      .then(([found]) => alive && setListing(found ?? null))
      .catch(() => alive && setListing(null));
    return () => {
      alive = false;
    };
  }, [id, me]);

  useFocusEffect(
    useCallback(() => {
      if (id) getSavedListingIds().then((ids) => setSaved(ids.includes(id)));
    }, [id])
  );

  if (!listing) {
    return (
      <SafeAreaView style={styles.safe}>
        {listing === null ? <Text style={styles.notFound}>This home is no longer listed.</Text> : null}
        <Button label="Back" variant="link" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} />
      </SafeAreaView>
    );
  }

  const sale = isSale(listing);
  const rating = formatRating(listing);
  const reviewCount = reviewCountFor(listing);
  const favourite = isGuestFavourite(listing);
  const amenities = amenitiesFor(listing);
  const { amount, unit } = priceParts(listing);
  const kind = bookingKindFor(listing);
  const areaLabel = `${listing.address_area}, ${listing.city}`;

  // Only a real home published by someone else can be written to or booked.
  const real = isSupabaseConfigured && isUuid(listing.id);
  const mine = !!me && listing.owner_id === me;
  const contactable = real && !mine;

  async function messageOwner() {
    if (!me) return router.push("/auth/login");
    setMessaging(true);
    setMessageError(null);
    const thread = await openConversation(me, listing!);
    if (!thread.ok) {
      setMessaging(false);
      return setMessageError(thread.message);
    }
    // A new thread gets a first line so the owner has something to answer.
    const existing = await fetchThread(me, thread.data).catch(() => null);
    if (existing && existing.messages.length === 0) {
      await sendMessage(me, thread.data, `Hi! I’m interested in ${listing!.title}. Is it still available?`);
    }
    setMessaging(false);
    router.push(`/messages/${thread.data}`);
  }

  function openBooking() {
    if (!me) return router.push("/auth/login");
    setBookingOpen(true);
  }

  async function toggleSave() {
    haptic.medium();
    const ids = await toggleSavedListing(listing!.id);
    setSaved(ids.includes(listing!.id));
  }

  return (
    <View style={styles.safe}>
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 120 }}>
        {/* Gallery */}
        <View style={{ height: galleryHeight, overflow: "visible" }}>
          <Animated.View style={[{ height: galleryHeight }, heroStyle]}>
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(e) => setGalleryIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
          >
            {listing.images.map((image) => (
              <Image key={image.id} source={{ uri: image.uri }} style={{ width, height: galleryHeight }} contentFit="cover" transition={motion.image} />
            ))}
          </ScrollView>
          </Animated.View>
          <Animated.View style={[styles.galleryControls, { top: insets.top + spacing.sm }, overlayStyle]}>
            <IconButton icon="chevron-back" accessibilityLabel="Back" variant="overlay" onPress={() => router.back()} />
            <View style={styles.galleryRight}>
              {contactable ? <IconButton icon="flag-outline" accessibilityLabel="Report this home" variant="overlay" onPress={() => setReportOpen(true)} /> : null}
              <IconButton icon={saved ? "heart" : "heart-outline"} accessibilityLabel={saved ? "Remove from wishlist" : "Save to wishlist"} selected={saved} variant="overlay" color={saved ? colors.primary : colors.text} onPress={toggleSave} />
            </View>
          </Animated.View>
          <View style={styles.galleryCounter}>
            <Text style={styles.galleryCounterText}>{galleryIndex + 1} / {listing.images.length}</Text>
          </View>
        </View>

        <View style={styles.content}>
          <Text style={styles.title}>{listing.title}</Text>
          <Text style={styles.subtitle}>{propertyTypeLabel[listing.property_type]} in {listing.address_area}, {listing.city}, {listing.country}</Text>
          <Text style={styles.specs}>{specsLine(listing)}</Text>

          {favourite ? (
            <View style={styles.favouriteCard}>
              <View style={styles.favouriteCol}>
                <Text style={styles.favouriteTitle}>Guest</Text>
                <Text style={styles.favouriteTitle}>favourite</Text>
              </View>
              <View style={styles.favouriteDivider} />
              <View style={styles.favouriteCol}>
                <Text style={styles.favouriteBig}>{rating}</Text>
                <View style={styles.stars}>
                  {[0, 1, 2, 3, 4].map((i) => <Ionicons key={i} name="star" size={10} color={colors.text} />)}
                </View>
              </View>
              <View style={styles.favouriteDivider} />
              <View style={styles.favouriteCol}>
                <Text style={styles.favouriteBig}>{reviewCount}</Text>
                <Text style={styles.favouriteSmall}>Reviews</Text>
              </View>
            </View>
          ) : (
            <View style={styles.ratingRow}>
              <Ionicons name="star" size={14} color={colors.text} />
              <Text style={styles.ratingText}>{rating}</Text>
              {reviewCount > 0 ? <Text style={styles.ratingDot}>·</Text> : null}
              {reviewCount > 0 ? <Text style={styles.ratingReviews}>{reviewCount} reviews</Text> : null}
            </View>
          )}

          <Divider />

          {/* Host */}
          <View style={styles.hostRow}>
            <Avatar name="Owner" size={44} />
            <View style={{ flex: 1, marginLeft: spacing.md }}>
              <Text style={styles.hostName}>Listed by the owner</Text>
              <Text style={styles.hostMeta}>
                {listing.verified_owner ? "Verified owner" : "Owner not yet verified"}
                {listing.last_verified_at ? ` · Checked ${listing.last_verified_at}` : ""}
              </Text>
            </View>
            {listing.verified_owner ? <Ionicons name="shield-checkmark" size={22} color={colors.primary} /> : null}
          </View>
          {contactable ? <Button label="Message owner" variant="outline" icon="chatbubble-outline" loading={messaging} onPress={messageOwner} style={{ marginTop: spacing.md }} /> : null}
          {mine ? <Button label="Manage in your dashboard" variant="outline" onPress={() => router.push("/owner-dashboard")} style={{ marginTop: spacing.md }} /> : null}
          {messageError ? <Text style={styles.muted}>{messageError}</Text> : null}

          <Divider />

          {/* Highlights */}
          <Highlight
            icon={listing.verified_property ? "shield-checkmark-outline" : "shield-outline"}
            title={listing.verified_property ? "Verified property" : "Verification pending"}
            body={listing.verified_property ? "Ownership documents were checked by Zouza." : "The owner has not completed property verification yet."}
          />
          <Highlight icon="chatbubbles-outline" title="Direct contact with the owner" body="No agency in between. Ask anything and request a viewing in the chat." />
          {listing.available_from ? (
            <Highlight icon="calendar-outline" title={`Available from ${formatDate(listing.available_from)}`} body={listing.minimum_stay ? `Minimum stay ${listing.minimum_stay}${listing.maximum_stay ? `, up to ${listing.maximum_stay}` : ""}.` : "Move in as soon as you are ready."} />
          ) : (
            <Highlight icon="key-outline" title="Direct-owner sale" body="Zouza does not process payments or give legal, tax or financial advice." />
          )}

          <Divider />

          {/* Description */}
          <Text style={styles.description} numberOfLines={descriptionExpanded ? undefined : 4}>{listing.description}</Text>
          <Pressable onPress={() => setDescriptionExpanded((v) => !v)} style={styles.showMore}>
            <Text style={styles.showMoreText}>{descriptionExpanded ? "Show less" : "Show more"}</Text>
            <Ionicons name={descriptionExpanded ? "chevron-up" : "chevron-forward"} size={16} color={colors.text} />
          </Pressable>

          <Divider />

          {/* Amenities */}
          <Text style={styles.sectionTitle}>What this place offers</Text>
          {amenities.slice(0, 6).map((a) => (
            <View key={a.label} style={styles.amenityRow}>
              <Ionicons name={a.icon} size={24} color={colors.text} />
              <Text style={styles.amenityLabel}>{a.label}</Text>
            </View>
          ))}
          <Collapsible open={allAmenities}>
            {amenities.slice(6).map((a) => (
              <View key={a.label} style={styles.amenityRow}>
                <Ionicons name={a.icon} size={24} color={colors.text} />
                <Text style={styles.amenityLabel}>{a.label}</Text>
              </View>
            ))}
          </Collapsible>
          {amenities.length > 6 ? (
            <Button
              label={allAmenities ? "Show fewer amenities" : `Show all ${amenities.length} amenities`}
              variant="outline"
              onPress={() => setAllAmenities((v) => !v)}
              style={{ marginTop: spacing.md }}
            />
          ) : null}

          <Divider />

          {/* Price details */}
          <Text style={styles.sectionTitle}>Price details</Text>
          {sale ? (
            <>
              <PriceRow label="Asking price" value={formatMoney(listing.price_sale ?? 0)} />
              <PriceRow label="Estimated purchase costs" value="10–13%" />
              <PriceRow label="Zouza fee" value="€0" />
              <View style={styles.priceTotalDivider} />
              <PriceRow label="Total (excl. purchase costs)" value={formatMoney(listing.price_sale ?? 0)} emphasize />
            </>
          ) : (
            <>
              <PriceRow label="Monthly rent" value={formatMoney(listing.price_monthly ?? 0)} />
              <PriceRow label="Utilities (est.)" value={listing.utilities_monthly != null ? formatMoney(listing.utilities_monthly) : "—"} />
              <PriceRow label="Deposit" value={listing.deposit != null ? formatMoney(listing.deposit) : "—"} />
              <PriceRow label="Zouza fee" value="€0" />
              <View style={styles.priceTotalDivider} />
              <PriceRow label="Total due at move-in" value={formatMoney((listing.price_monthly ?? 0) + (listing.utilities_monthly ?? 0) + (listing.deposit ?? 0))} emphasize />
              <Text style={styles.muted}>Every euro goes to the owner or comes back to you as the deposit.</Text>
            </>
          )}

          <Divider />

          {/* Where you’ll be */}
          <Text style={styles.sectionTitle}>Where you’ll be</Text>
          <Text style={[styles.muted, { marginBottom: spacing.md }]}>{areaLabel}, {listing.country}. The exact address is shared once a viewing or stay is confirmed.</Text>
          {center ? <ListingMap center={center} places={nearby} /> : null}
          <Pressable onPress={() => center && openUrl(showOnMapUrl(center, areaLabel))} style={styles.showMore}>
            <Text style={styles.showMoreText}>Open in Maps</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.text} />
          </Pressable>
          <Text style={[styles.sectionTitle, { marginTop: spacing.lg }]}>What’s nearby</Text>
          {center ? <NearbyPlaces center={center} onPlaces={onPlaces} /> : null}

          <Divider />

          {/* How to get there */}
          <Text style={styles.sectionTitle}>How to get there</Text>
          {center ? <TravelSection destination={center} destinationLabel={areaLabel} /> : null}

          <Divider />

          {/* FAQ */}
          <Text style={styles.sectionTitle}>Things to know</Text>
          {listing.faq.map((item, i) => (
            <View key={item.question} style={[styles.faqRow, i === listing.faq.length - 1 && { borderBottomWidth: 0 }]}>
              <Text style={styles.faqQ}>{item.question}</Text>
              <Text style={styles.faqA}>{item.answer}</Text>
            </View>
          ))}

          <Divider />

          <Text style={styles.sectionTitle}>Ask Suzi</Text>
          <Text style={[styles.muted, { marginBottom: spacing.md }]}>Ask about this home. Suzi answers from what the owner told us.</Text>
          <PropertyAgentPanel listing={listing} />

        </View>
      </Animated.ScrollView>

      {/* Collapsed header: appears as the photo scrolls away */}
      <Animated.View style={[styles.collapsedHeader, { paddingTop: insets.top }, headerStyle]} pointerEvents="box-none">
        <BlurView tint="light" intensity={60} experimentalBlurMethod="dimezisBlurView" style={StyleSheet.absoluteFill} />
        <View style={styles.collapsedTint} />
        <View style={styles.collapsedRow}>
          <IconButton icon="chevron-back" accessibilityLabel="Back" variant="plain" size={40} onPress={() => router.back()} />
          <Text style={styles.collapsedTitle} numberOfLines={1}>{listing.title}</Text>
          <IconButton icon={saved ? "heart" : "heart-outline"} accessibilityLabel={saved ? "Remove from wishlist" : "Save to wishlist"} selected={saved} variant="plain" size={40} color={saved ? colors.primary : colors.text} onPress={toggleSave} />
        </View>
      </Animated.View>

      {/* Sticky bottom bar (glass) */}
      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
        <BlurView tint="light" intensity={60} experimentalBlurMethod="dimezisBlurView" style={StyleSheet.absoluteFill} />
        <View style={styles.bottomTint} />
        <View style={{ flex: 1 }}>
          <Text style={styles.barPrice}>
            <Text style={styles.barPriceAmount}>{amount}</Text>
            {unit ? <Text style={styles.barPriceUnit}> {unit}</Text> : null}
          </Text>
          <Pressable disabled={!contactable} onPress={openBooking}>
            <Text style={styles.barMeta}>{kind === "stay" ? "Select dates" : listing.available_from ? `Available ${formatDate(listing.available_from)}` : "Pick a viewing day"}</Text>
          </Pressable>
        </View>
        {contactable ? <Button label={bookingCopy[kind].cta} onPress={openBooking} style={{ minWidth: 150 }} /> : null}
      </View>

      <BookingSheet
        listing={listing}
        visible={bookingOpen}
        onClose={() => setBookingOpen(false)}
        onSubmitted={(_booking, conversationId) => {
          setBookingOpen(false);
          router.push(conversationId ? `/messages/${conversationId}` : "/bookings");
        }}
      />
      <ReportSheet
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        target={{ type: "listing", id: listing.id }}
        personId={listing.owner_id}
        onBlocked={() => router.replace("/(tabs)")}
      />
    </View>
  );
}

function Highlight({ icon, title, body }: { icon: keyof typeof Ionicons.glyphMap; title: string; body: string }) {
  return (
    <View style={styles.highlight}>
      <Ionicons name={icon} size={24} color={colors.text} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, marginLeft: spacing.md }}>
        <Text style={styles.highlightTitle}>{title}</Text>
        <Text style={styles.highlightBody}>{body}</Text>
      </View>
    </View>
  );
}

function PriceRow({ label, value, emphasize }: { label: string; value: string; emphasize?: boolean }) {
  return (
    <View style={styles.priceRow}>
      <Text style={[styles.priceLabel, emphasize && styles.priceEmphasis]}>{label}</Text>
      <Text style={[styles.priceValue, emphasize && styles.priceEmphasis]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stars: { flexDirection: "row", alignItems: "center", gap: 1, marginTop: 2 },
  safe: { flex: 1, backgroundColor: colors.bg },
  notFound: { padding: spacing.lg, ...typography.body, color: colors.text },
  galleryControls: { position: "absolute", left: spacing.md, right: spacing.md, flexDirection: "row", justifyContent: "space-between" },
  galleryRight: { flexDirection: "row", gap: spacing.sm + 2 },
  galleryCounter: {
    position: "absolute", bottom: spacing.md, right: spacing.md,
    backgroundColor: colors.overlayPill, borderRadius: radius.xs, paddingVertical: 4, paddingHorizontal: spacing.sm + 2,
  },
  galleryCounterText: { ...typography.microBold, color: colors.white },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  title: { ...typography.h2, color: colors.text },
  subtitle: { ...typography.body, color: colors.text, marginTop: spacing.sm },
  specs: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  ratingRow: { flexDirection: "row", alignItems: "center", marginTop: spacing.md, gap: 4 },
  ratingText: { ...typography.smallBold, color: colors.text },
  ratingDot: { ...typography.small, color: colors.text },
  ratingReviews: { ...typography.smallBold, color: colors.text, textDecorationLine: "underline" },
  favouriteCard: {
    flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingVertical: spacing.md, marginTop: spacing.lg,
  },
  favouriteCol: { flex: 1, alignItems: "center", justifyContent: "center" },
  favouriteDivider: { width: 1, height: 36, backgroundColor: colors.border },
  favouriteTitle: { ...typography.h4, color: colors.text, lineHeight: 18 },
  favouriteBig: { ...typography.h3, color: colors.text },
  favouriteSmall: { ...typography.micro, color: colors.text, textDecorationLine: "underline", marginTop: 2 },
  hostRow: { flexDirection: "row", alignItems: "center" },
  hostName: { ...typography.bodyBold, color: colors.text },
  hostMeta: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  highlight: { flexDirection: "row", marginBottom: spacing.lg },
  highlightTitle: { ...typography.bodyBold, color: colors.text },
  highlightBody: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  description: { ...typography.body, color: colors.text },
  showMore: { flexDirection: "row", alignItems: "center", marginTop: spacing.sm, gap: 2 },
  showMoreText: { ...typography.bodyBold, color: colors.text, textDecorationLine: "underline" },
  sectionTitle: { ...typography.h2, color: colors.text, marginBottom: spacing.md },
  amenityRow: { flexDirection: "row", alignItems: "center", paddingVertical: spacing.sm + 4, gap: spacing.md },
  amenityLabel: { ...typography.body, color: colors.text },
  priceRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: spacing.sm },
  priceLabel: { ...typography.body, color: colors.text },
  priceValue: { ...typography.body, color: colors.text },
  priceEmphasis: { fontWeight: "600" },
  priceTotalDivider: { height: 1, backgroundColor: colors.divider, marginVertical: spacing.sm },
  muted: { ...typography.small, color: colors.textSecondary },
  faqRow: { paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  faqQ: { ...typography.bodyBold, color: colors.text },
  faqA: { ...typography.small, color: colors.textSecondary, marginTop: spacing.xs },
  bottomBar: {
    position: "absolute", left: 0, right: 0, bottom: 0,
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: spacing.lg, paddingTop: spacing.md,
    backgroundColor: "transparent", overflow: "hidden", ...shadow.bar,
  },
  bottomTint: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(255,255,255,0.78)", borderTopWidth: 1, borderTopColor: "rgba(0,0,0,0.04)" },
  collapsedHeader: { position: "absolute", top: 0, left: 0, right: 0, overflow: "hidden" },
  collapsedTint: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(255,255,255,0.82)", borderBottomWidth: 1, borderBottomColor: "rgba(0,0,0,0.05)" },
  collapsedRow: { height: 52, flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.sm, gap: spacing.sm },
  collapsedTitle: { flex: 1, textAlign: "center", ...typography.h4, color: colors.text },
  barPrice: {},
  barPriceAmount: { ...typography.bodyBold, color: colors.text },
  barPriceUnit: { ...typography.body, color: colors.text },
  barMeta: { ...typography.small, color: colors.text, textDecorationLine: "underline", marginTop: 2 },
});
