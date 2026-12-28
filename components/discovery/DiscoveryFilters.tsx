import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, shadow, spacing, typography } from "../../constants/theme";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Divider } from "../ui/Divider";
import { ScreenHeader } from "../ui/ScreenHeader";
import { pricePresets } from "../../lib/listings/filter";
import { useDiscovery } from "../../lib/store/discovery";
import { formatDistance } from "../../lib/geo/nearby";
import { useLocale, useT } from "../../lib/i18n/native";
import { useFormat } from "../../lib/i18n/useFormat";
import type { Listing } from "../../types";
import type { DistanceConstraint, ProximityKind, SearchCriteria } from "../../types/search";

const propertyIcons: Record<Listing["property_type"], keyof typeof Ionicons.glyphMap> = {
  apartment: "business-outline", villa: "home-outline", townhouse: "storefront-outline", studio: "cube-outline", loft: "layers-outline", house: "home",
};
const propertyTypes = Object.keys(propertyIcons) as Listing["property_type"][];
const nearOptions: { kind: ProximityKind; icon: keyof typeof Ionicons.glyphMap; km: number }[] = [
  { kind: "beach", icon: "sunny-outline", km: 1.2 },
  { kind: "supermarket", icon: "cart-outline", km: 1 },
  { kind: "school", icon: "school-outline", km: 2 },
  { kind: "transport", icon: "bus-outline", km: 1 },
  { kind: "restaurants", icon: "restaurant-outline", km: 1 },
  { kind: "airport", icon: "airplane-outline", km: 15 },
];
const sorts = ["recommended", "price_asc", "price_desc"] as const;

export function countActiveCriteria(c: SearchCriteria) {
  let n = 0;
  if (c.propertyTypes?.length) n++;
  if (c.budgetMax != null || c.budgetMin != null) n++;
  if (c.bedroomsMin) n++;
  if (c.bathroomsMin) n++;
  if (c.areaMin || c.areaMax) n++;
  for (const k of ["pool", "garage", "furnished", "seaView", "pets", "verifiedOnly"] as const) if (c[k]) n++;
  if (c.distance?.length) n += c.distance.length;
  if (c.surroundings?.on) n += c.surroundings.criteria.length;
  if (c.rentalDuration) n++;
  return n;
}

interface DiscoveryFiltersProps {
  visible: boolean;
  onClose: () => void;
}

/** The same Airbnb filter sheet, now writing straight into the shared criteria Zouza also edits. */
export function DiscoveryFilters({ visible, onClose }: DiscoveryFiltersProps) {
  const t = useT();
  const format = useFormat();
  const { locale } = useLocale();
  const c = useDiscovery((s) => s.criteria);
  const intent = useDiscovery((s) => s.intent);
  const set = useDiscovery((s) => s.setCriteria);
  const clear = useDiscovery((s) => s.clearFilters);
  const count = useDiscovery((s) => (s.result ? s.result.items.length - (s.result.unchecked ?? 0) : 0));
  const isRental = intent !== "buy";

  function toggleType(t: Listing["property_type"]) {
    const current = c.propertyTypes ?? [];
    set({ propertyTypes: current.includes(t) ? current.filter((x) => x !== t) : [...current, t] });
  }
  function toggleNear(opt: (typeof nearOptions)[number]) {
    const current = c.distance ?? [];
    const exists = current.some((d) => d.to === opt.kind);
    const next: DistanceConstraint[] = exists ? current.filter((d) => d.to !== opt.kind) : [...current, { to: opt.kind, maxKm: opt.km }];
    set({ distance: next });
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <ScreenHeader title={t("bar.filters")} leading="close" onLeading={onClose} />
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Text style={styles.sectionTitle}>{t("filters.type")}</Text>
          <View style={styles.tileGrid}>
            {propertyTypes.map((type) => {
              const active = c.propertyTypes?.includes(type);
              return (
                <Pressable key={type} onPress={() => toggleType(type)} accessibilityRole="button" accessibilityState={{ selected: !!active }} style={({ pressed }) => [styles.tile, active && styles.tileActive, pressed && styles.tilePressed]}>
                  <Ionicons name={propertyIcons[type]} size={26} color={active ? colors.primaryDark : colors.text} />
                  <Text style={styles.tileLabel}>{t(`type.${type}`)}</Text>
                </Pressable>
              );
            })}
          </View>

          <Divider />
          <Text style={styles.sectionTitle}>{t("filters.price")}</Text>
          <Text style={styles.sectionBody}>{t(isRental ? "filters.price.rent" : "filters.price.sale")}</Text>
          <View style={styles.chipRow}>
            {pricePresets(intent === "buy" ? "buy" : "rent").map((p) => (
              <Chip key={p.label} label={p.value === undefined ? t("filters.anyPrice") : t("filters.upTo", { price: format.price(p.value) })} active={c.budgetMax === p.value} onPress={() => set({ budgetMax: p.value })} />
            ))}
          </View>

          <Divider />
          <Text style={styles.sectionTitle}>{t("filters.rooms")}</Text>
          <Stepper label={t("filters.bedrooms")} value={c.bedroomsMin ?? 0} onChange={(v) => set({ bedroomsMin: v || undefined })} />
          <Stepper label={t("filters.bathrooms")} value={c.bathroomsMin ?? 0} onChange={(v) => set({ bathroomsMin: v || undefined })} />

          <Divider />
          <Text style={styles.sectionTitle}>{t("filters.amenities")}</Text>
          <View style={styles.chipRow}>
            <Chip label={t("filters.pool")} icon="water-outline" active={!!c.pool} onPress={() => set({ pool: !c.pool || undefined })} />
            <Chip label={t("filters.seaView")} icon="sunny-outline" active={!!c.seaView} onPress={() => set({ seaView: !c.seaView || undefined })} />
            <Chip label={t("filters.parking")} icon="car-outline" active={!!c.garage} onPress={() => set({ garage: !c.garage || undefined })} />
            {isRental ? (
              <>
                <Chip label={t("filters.pets")} icon="paw-outline" active={!!c.pets} onPress={() => set({ pets: !c.pets || undefined })} />
                <Chip label={t("filters.furnished")} icon="bed-outline" active={!!c.furnished} onPress={() => set({ furnished: !c.furnished || undefined })} />
              </>
            ) : null}
          </View>

          <Divider />
          <Text style={styles.sectionTitle}>{t("filters.near")}</Text>
          <Text style={styles.sectionBody}>{t("filters.near.note")}</Text>
          <View style={styles.chipRow}>
            {nearOptions.map((o) => (
              <Chip key={o.kind} label={t("filters.near.option", { what: t(`filters.near.${o.kind}`), d: formatDistance(o.km, locale) })} icon={o.icon} active={!!c.distance?.some((d) => d.to === o.kind)} onPress={() => toggleNear(o)} />
            ))}
          </View>

          <Divider />
          <Text style={styles.sectionTitle}>{t("filters.sort")}</Text>
          {sorts.map((key) => (
            <Pressable key={key} style={styles.radioRow} accessibilityRole="radio" accessibilityState={{ checked: (c.sort ?? "recommended") === key }} onPress={() => set({ sort: key })}>
              <Text style={styles.radioLabel}>{t(`filters.sort.${key}`)}</Text>
              <View style={[styles.radio, (c.sort ?? "recommended") === key && styles.radioActive]}>
                {(c.sort ?? "recommended") === key ? <View style={styles.radioDot} /> : null}
              </View>
            </Pressable>
          ))}
        </ScrollView>

        <View style={styles.footer}>
          <Button label={t("filters.clearAll")} variant="link" onPress={clear} />
          <Button label={format.count("count.showHomes", count)} onPress={onClose} style={{ minWidth: 160 }} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const t = useT();
  const format = useFormat();
  return (
    <View style={styles.stepperRow}>
      <Text style={styles.stepperLabel}>{label}</Text>
      <View style={styles.stepperControls}>
        <Pressable onPress={() => onChange(Math.max(0, value - 1))} accessibilityRole="button" accessibilityLabel={t("app.less", { what: label })} hitSlop={6} disabled={value === 0} style={[styles.stepperButton, value === 0 && styles.stepperDisabled]}>
          <Ionicons name="remove" size={18} color={colors.textSecondary} />
        </Pressable>
        <Text style={styles.stepperValue}>{value === 0 ? t("filters.any") : t("filters.atLeast", { n: format.number(value) })}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t("app.more", { what: label })} hitSlop={6} onPress={() => onChange(Math.min(8, value + 1))} style={styles.stepperButton}>
          <Ionicons name="add" size={18} color={colors.textSecondary} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.white },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.xl },
  sectionTitle: { ...typography.h2, color: colors.text, marginBottom: spacing.md },
  sectionBody: { ...typography.small, color: colors.textSecondary, marginTop: -spacing.sm, marginBottom: spacing.md },
  tileGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm + 4 },
  tile: { width: "31%", height: 92, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.sm + 4, justifyContent: "space-between", backgroundColor: colors.white },
  tileActive: { borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.primaryTint },
  tilePressed: { opacity: 0.7 },
  tileLabel: { ...typography.smallMedium, fontSize: 13, color: colors.text },
  chipRow: { flexDirection: "row", flexWrap: "wrap" },
  stepperRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: spacing.md },
  stepperLabel: { ...typography.body, color: colors.text },
  stepperControls: { flexDirection: "row", alignItems: "center" },
  stepperButton: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: colors.textSecondary, alignItems: "center", justifyContent: "center" },
  stepperDisabled: { opacity: 0.3 },
  stepperValue: { ...typography.body, color: colors.text, width: 56, textAlign: "center" },
  toggleRow: { flexDirection: "row", alignItems: "center", paddingVertical: spacing.md },
  toggleTitle: { ...typography.body, color: colors.text },
  toggleBody: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  radioRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: spacing.md - 2 },
  radioLabel: { ...typography.body, color: colors.text },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: colors.textSecondary, alignItems: "center", justifyContent: "center" },
  radioActive: { borderColor: colors.primary, backgroundColor: colors.primary },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.white },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderTopWidth: 1, borderTopColor: colors.divider, backgroundColor: colors.white, ...shadow.bar },
});
