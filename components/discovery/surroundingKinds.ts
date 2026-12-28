import type { Ionicons } from "@expo/vector-icons";
import type { NearbyCategory, NearbyCriterion } from "../../lib/geo/nearby";

/** What a home can be asked to have around it, with a sensible first distance. */
export const SURROUNDING_KINDS: { category: NearbyCategory; icon: keyof typeof Ionicons.glyphMap; km: number }[] = [
  { category: "school", icon: "school-outline", km: 1 },
  { category: "supermarket", icon: "cart-outline", km: 0.5 },
  { category: "park", icon: "leaf-outline", km: 1 },
  { category: "transit", icon: "bus-outline", km: 0.5 },
  { category: "healthcare", icon: "medkit-outline", km: 2 },
];

export const surroundingIcon = (category: NearbyCategory) => SURROUNDING_KINDS.find((k) => k.category === category)?.icon ?? "location-outline";

/** The sheet's order, whatever order they were switched on in. */
export const inOrder = (criteria: NearbyCriterion[]) =>
  SURROUNDING_KINDS.flatMap((k) => criteria.find((c) => c.category === k.category) ?? []);
