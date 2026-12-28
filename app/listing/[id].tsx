import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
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
import { AmenitiesSection, MoveInDetails, OccupancyLine, OtherDetailsSection, RentToOwnSection, declaredMoveIn } from "../../components/listing/DetailsSections";
import { EditedLabel } from "../../components/listing/EditedLabel";
import { ownWords } from "../../components/listing/fields";
import { PhotoViewer } from "../../components/listing/PhotoViewer";
import { Badge } from "../../components/ui/Badge";
import { ListingMap } from "../../components/map/ListingMap";
import { NearbyPlaces } from "../../components/map/NearbyPlaces";
import { TravelSection } from "../../components/map/TravelSection";
import { BookingSheet } from "../../components/booking/BookingSheet";
import { coordsFor } from "../../lib/geo/cities";
import { openUrl, showOnMapUrl } from "../../lib/geo/travel";
import type { NearbyPlace } from "../../lib/geo/places";
import { bookingKindFor } from "../../lib/booking/dates";
import { findListings } from "../../lib/listings/lookup";
import { ReportSheet } from "../../components/safety/ReportSheet";
import { useSession } from "../../lib/auth/session";
import { fetchThread, openConversation, sendMessage } from "../../lib/supabase/social";
import { isSupabaseConfigured } from "../../lib/supabase/client";
import { isUuid } from "../../lib/social/map";
import { BACK_ICON, FORWARD_ICON } from "../../lib/i18n/direction";
import { useT, type Translate } from "../../lib/i18n/native";
import { walkThroughOnWeb } from "../../lib/listings/webLinks";
import { getSavedListingIds, toggleSavedListing } from "../../lib/storage/saved";
import {
  bathroomsText,
  bedroomsText,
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

const badge = { identity: "verify.badge.identity", ownership: "verify.badge.ownership", agent: "verify.badge.authorization" } as const;

type Amenity = { icon: keyof typeof Ionicons.glyphMap; label: string };

/** Only what the owner told us. Pool and parking are here for homes that don't describe them further down. */
function amenitiesFor(listing: Listing, t: Translate): Amenity[] {
  const list: Amenity[] = [
    { icon: "bed-outline", label: bedroomsText(listing.bedrooms) },
    { icon: "water-outline", label: bathroomsText(listing.bathrooms) },
    { icon: "resize-outline", label: t("listing.livingSpace", { n: listing.size_m2 }) },
  ];
  const described = (kind: string) => listing.amenities?.some((a) => a.kind === kind);
  if (listing.pool && !described("pool")) list.push({ icon: "water", label: t("amenity.pool") });
  if (listing.sea_view) list.push({ icon: "sunny-outline", label: t("feature.seaView") });
  if (listing.garage && !described("parking")) list.push({ icon: "car-outline", label: t("amenity.parking") });
  if (listing.pets_allowed) list.push({ icon: "paw-outline", label: t("feature.petsAllowed") });
  if (listing.furnished) list.push({ icon: "cube-outline", label: t("feature.furnished") });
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
  const t = useT();
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [viewer, setViewer] = useState<number | null>(null);
  const [planOpen, setPlanOpen] = useState(false);
  const gallery = useRef<ComponentRef<typeof ScrollView>>(null);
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
        {listing === null ? <Text style={styles.notFound}>{t("home.gone")}</Text> : null}
        <Button label={t("common.back")} variant="link" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} />
      </SafeAreaView>
    );
  }

  const sale = isSale(listing);
  const rating = formatRating(listing);
  const reviewCount = reviewCountFor(listing);
  const favourite = isGuestFavourite(listing);
  const amenities = amenitiesFor(listing, t);
  const { amount, unit } = priceParts(listing);
  // Exact only when the owner's own pin says so; without one the map uses the area or the city.
  const approximate = listing.location_approximate !== false || listing.lat == null || listing.lng == null;
  const agent = listing.lister_type === "agent";
  const checks = (["identity", "ownership", "agent"] as const).filter(
    (c) => ({ identity: listing.verified_owner, ownership: listing.verified_property, agent: agent && listing.verified_authorization })[c]
  );
  const currency = listing.currency;
  const moveIn = sale ? null : declaredMoveIn(listing);
  // Without a stated deposit there is no total to give, only the parts that are known.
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
      await sendMessage(me, thread.data, t("home.firstMessage", { title: listing!.title }));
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
            ref={gallery}
            style={styles.gallery}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(e) => setGalleryIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
          >
            {listing.images.map((image, i) => (
              <Pressable
                key={image.id}
                onPress={() => setViewer(i)}
                accessibilityRole="imagebutton"
                accessibilityLabel={t("gallery.open", { n: i + 1, total: listing.images.length })}
                style={{ width, height: galleryHeight }}
              >
                <Image source={{ uri: image.uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={motion.image} />
                <EditedLabel kind={image.kind} />
              </Pressable>
            ))}
          </ScrollView>
          </Animated.View>
          <Animated.View style={[styles.galleryControls, { top: insets.top + spacing.sm }, overlayStyle]}>
            <IconButton icon={BACK_ICON} accessibilityLabel={t("common.back")} variant="overlay" onPress={() => router.back()} />
            <View style={styles.galleryRight}>
              {contactable ? <IconButton icon="flag-outline" accessibilityLabel={t("home.report")} variant="overlay" onPress={() => setReportOpen(true)} /> : null}
              <IconButton icon={saved ? "heart" : "heart-outline"} accessibilityLabel={t(saved ? "home.unsave" : "home.save")} selected={saved} variant="overlay" color={saved ? colors.primary : colors.text} onPress={toggleSave} />
            </View>
          </Animated.View>
          {listing.images.length > 0 ? (
            <View style={styles.galleryCounter} pointerEvents="none">
              <Text style={styles.galleryCounterText}>{galleryIndex + 1} / {listing.images.length}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.content}>
          {listing.status === "draft" ? <Badge label={t("draft.badge")} tone="muted" style={styles.tag} /> : null}
          {listing.rent_to_own ? <Badge label={t("rto.badge")} tone="brand" style={styles.tag} /> : null}
          <Text style={[styles.title, ownWords]}>{listing.title}</Text>
          <Text style={styles.subtitle}>{t("home.place", { type: propertyTypeLabel[listing.property_type], area: listing.address_area, city: listing.city, country: listing.country })}</Text>
          <Text style={styles.specs}>{specsLine(listing)}</Text>
          <OccupancyLine listing={listing} />

          {favourite ? (
            <View style={styles.favouriteCard}>
              <View style={styles.favouriteCol}>
                <Text style={styles.favouriteTitle}>{t("listing.guestFavourite")}</Text>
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
                <Text style={styles.favouriteSmall}>{t("listing.reviewsLabel")}</Text>
              </View>
            </View>
          ) : (
            <View style={styles.ratingRow}>
              <Ionicons name="star" size={14} color={colors.text} />
              <Text style={styles.ratingText}>{rating}</Text>
              {reviewCount > 0 ? <Text style={styles.ratingDot}>·</Text> : null}
              {reviewCount > 0 ? <Text style={styles.ratingReviews}>{t("listing.reviews", { n: reviewCount })}</Text> : null}
            </View>
          )}

          <Divider />

          {/* Host */}
          <View style={styles.hostRow}>
            <Avatar name={t(agent ? "home.role.agent" : "home.role.owner")} size={44} />
            <View style={{ flex: 1, marginStart: spacing.md }}>
              <Text style={styles.hostName}>{t(agent ? "lister.byAgent" : "lister.byOwner")}</Text>
              <Text style={styles.hostMeta}>
                {checks.length > 0 ? checks.map((c) => t(badge[c])).join(" · ") : t("verified.none")}
                {checks.length > 0 && listing.last_verified_at ? ` · ${formatDate(listing.last_verified_at)}` : ""}
              </Text>
            </View>
          </View>
          {contactable ? <Button label={t(agent ? "home.messageAgent" : "home.messageOwner")} variant="outline" icon="chatbubble-outline" loading={messaging} onPress={messageOwner} style={{ marginTop: spacing.md }} /> : null}
          {mine ? <Button label={t("home.manage")} variant="outline" onPress={() => router.push("/owner-dashboard")} style={{ marginTop: spacing.md }} /> : null}
          {messageError ? <Text style={styles.muted}>{messageError}</Text> : null}

          <Divider />

          {/* Highlights */}
          {/* Each check stands for itself: knowing who someone is does not show the home is theirs. */}
          {checks.length > 0 ? (
            checks.map((c) => <Highlight key={c} icon="shield-checkmark-outline" title={t(badge[c])} body={t(`verified.${c}.body`)} />)
          ) : (
            <Highlight icon="shield-outline" title={t("verified.none")} body={t("verified.none.body")} />
          )}
          {agent ? null : <Highlight icon="chatbubbles-outline" title={t("home.direct")} body={t("home.direct.body")} />}
          {listing.available_from ? (
            <Highlight icon="calendar-outline" title={t("home.availableFrom", { date: formatDate(listing.available_from) })} body={!listing.minimum_stay ? t("home.moveInReady") : listing.maximum_stay ? t("home.minMaxStay", { min: listing.minimum_stay, max: listing.maximum_stay }) : t("home.minStay", { min: listing.minimum_stay })} />
          ) : !sale || agent ? null : (
            <Highlight icon="key-outline" title={t("home.directSale")} body={t("home.directSale.body")} />
          )}

          <Divider />

          {/* Description */}
          <Text style={[styles.description, ownWords]} numberOfLines={descriptionExpanded ? undefined : 4}>{listing.description}</Text>
          <Pressable onPress={() => setDescriptionExpanded((v) => !v)} style={styles.showMore}>
            <Text style={styles.showMoreText}>{t(descriptionExpanded ? "common.showLess" : "common.showMore")}</Text>
            <Ionicons name={descriptionExpanded ? "chevron-up" : FORWARD_ICON} size={16} color={colors.text} />
          </Pressable>

          <Divider />

          {/* Amenities */}
          <Text style={styles.sectionTitle}>{t("home.offers")}</Text>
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
              label={allAmenities ? t("home.offers.fewer") : t("home.offers.all", { n: amenities.length })}
              variant="outline"
              onPress={() => setAllAmenities((v) => !v)}
              style={{ marginTop: spacing.md }}
            />
          ) : null}

          <Divider />

          <AmenitiesSection listing={listing} />
          <OtherDetailsSection listing={listing} />
          <RentToOwnSection listing={listing} />

          {listing.floor_plan_url ? (
            <>
              <Text style={styles.sectionTitle}>{t("plan.title")}</Text>
              {listing.floor_plan_model_status === "approved" ? (
                <Button label={t("plan3d.open")} icon="open-outline" variant="outline" onPress={() => void openUrl(walkThroughOnWeb(listing.id))} style={{ marginBottom: spacing.md }} />
              ) : null}
              <Pressable onPress={() => setPlanOpen(true)} accessibilityRole="imagebutton" accessibilityLabel={t("plan.open")}>
                <Image source={{ uri: listing.floor_plan_url }} style={styles.plan} contentFit="contain" transition={motion.image} />
              </Pressable>
              <Text style={[styles.muted, { marginTop: spacing.xs }]}>{t("plan.original")}</Text>
              <Divider />
            </>
          ) : null}

          {/* Price details */}
          <Text style={styles.sectionTitle}>{t("home.price")}</Text>
          {sale ? (
            <>
              <PriceRow label={t("home.askingPrice")} value={formatMoney(listing.price_sale ?? 0, currency)} />
              <PriceRow label={t("home.purchaseCosts")} value={t("home.purchaseCosts.value")} />
              <PriceRow label={t("home.zouzaFee")} value={formatMoney(0, currency)} />
            </>
          ) : (
            <>
              {moveIn ? (
                <MoveInDetails listing={listing} breakdown={moveIn} />
              ) : (
                <>
                  <PriceRow label={t("rental.rent")} value={formatMoney(listing.price_monthly ?? 0, currency)} />
                  <PriceRow label={t("home.utilities")} value={listing.utilities_monthly != null ? formatMoney(listing.utilities_monthly, currency) : "—"} />
                  <PriceRow label={t("rental.deposit")} value={listing.deposit != null ? formatMoney(listing.deposit, currency) : "—"} />
                  <Text style={styles.muted}>{t("moveIn.notDeclared")}</Text>
                </>
              )}
              <PriceRow label={t("home.zouzaFee")} value={formatMoney(0, currency)} />
            </>
          )}

          <Divider />

          {/* Where you’ll be */}
          <Text style={styles.sectionTitle}>{t("home.where")}</Text>
          <Text style={[styles.muted, { marginBottom: spacing.md }]}>{t("home.where.body", { area: areaLabel, country: listing.country })}</Text>
          {center ? <ListingMap center={center} places={nearby} label={areaLabel} approximate={approximate} /> : null}
          <Pressable onPress={() => center && openUrl(showOnMapUrl(center, areaLabel))} style={styles.showMore}>
            <Text style={styles.showMoreText}>{t("home.openInMaps")}</Text>
            <Ionicons name={FORWARD_ICON} size={16} color={colors.text} />
          </Pressable>
          <Text style={[styles.sectionTitle, { marginTop: spacing.lg }]}>{t("home.nearby")}</Text>
          {center ? <NearbyPlaces center={center} onPlaces={onPlaces} approximate={approximate} /> : null}

          <Divider />

          {/* How to get there */}
          <Text style={styles.sectionTitle}>{t("home.travel")}</Text>
          {center ? <TravelSection destination={center} destinationLabel={areaLabel} /> : null}

          <Divider />

          {/* FAQ */}
          <Text style={styles.sectionTitle}>{t("home.faq")}</Text>
          {listing.faq.map((item, i) => (
            <View key={item.question} style={[styles.faqRow, i === listing.faq.length - 1 && { borderBottomWidth: 0 }]}>
              <Text style={[styles.faqQ, ownWords]}>{item.question}</Text>
              <Text style={[styles.faqA, ownWords]}>{item.answer}</Text>
            </View>
          ))}

          <Divider />

          <Text style={styles.sectionTitle}>{t("home.ask")}</Text>
          <Text style={[styles.muted, { marginBottom: spacing.md }]}>{t("home.ask.body")}</Text>
          <PropertyAgentPanel listing={listing} />

        </View>
      </Animated.ScrollView>

      {/* Collapsed header: appears as the photo scrolls away */}
      <Animated.View style={[styles.collapsedHeader, { paddingTop: insets.top }, headerStyle]} pointerEvents="box-none">
        <BlurView tint="light" intensity={60} experimentalBlurMethod="dimezisBlurView" style={StyleSheet.absoluteFill} />
        <View style={styles.collapsedTint} />
        <View style={styles.collapsedRow}>
          <IconButton icon={BACK_ICON} accessibilityLabel={t("common.back")} variant="plain" size={40} onPress={() => router.back()} />
          <Text style={styles.collapsedTitle} numberOfLines={1}>{listing.title}</Text>
          <IconButton icon={saved ? "heart" : "heart-outline"} accessibilityLabel={t(saved ? "home.unsave" : "home.save")} selected={saved} variant="plain" size={40} color={saved ? colors.primary : colors.text} onPress={toggleSave} />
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
            <Text style={styles.barMeta}>{kind === "stay" ? t("home.bar.dates") : listing.available_from ? t("home.bar.available", { date: formatDate(listing.available_from) }) : t("home.bar.viewing")}</Text>
          </Pressable>
        </View>
        {contactable ? <Button label={t(`home.cta.${kind}`)} onPress={openBooking} style={{ minWidth: 150 }} /> : null}
      </View>

      <PhotoViewer
        images={listing.images}
        index={viewer}
        onClose={(at) => {
          setViewer(null);
          setGalleryIndex(at);
          gallery.current?.scrollTo({ x: at * width, animated: false });
        }}
      />
      <PhotoViewer
        images={listing.floor_plan_url ? [{ id: "plan", listing_id: listing.id, uri: listing.floor_plan_url, position: 0 }] : []}
        index={planOpen ? 0 : null}
        onClose={() => setPlanOpen(false)}
      />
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
      <View style={{ flex: 1, marginStart: spacing.md }}>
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
  plan: { width: "100%", aspectRatio: 4 / 3, borderRadius: radius.sm, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  // Paging is counted from the left in every language, and so are the photos.
  gallery: { direction: "ltr" },
  galleryControls: { position: "absolute", left: spacing.md, right: spacing.md, flexDirection: "row", justifyContent: "space-between" },
  galleryRight: { flexDirection: "row", gap: spacing.sm + 2 },
  galleryCounter: {
    position: "absolute", bottom: spacing.md, end: spacing.md,
    backgroundColor: colors.overlayPill, borderRadius: radius.xs, paddingVertical: 4, paddingHorizontal: spacing.sm + 2,
  },
  galleryCounterText: { ...typography.microBold, color: colors.white },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  tag: { marginBottom: spacing.sm },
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
