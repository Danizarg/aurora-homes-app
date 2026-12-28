import { I18nManager } from "react-native";
import { Ionicons } from "@expo/vector-icons";

const NAMES = {
  /** On to the next screen, or further along. */
  forward: ["chevron-forward", "chevron-back"],
  back: ["chevron-back", "chevron-forward"],
  go: ["arrow-forward", "arrow-back"],
} as const;

export type ArrowKind = keyof typeof NAMES;

/** An arrow's icon for the way the screen runs: Arabic and Persian read the other way round. */
export const arrowIcon = (kind: ArrowKind) => NAMES[kind][I18nManager.isRTL ? 1 : 0];

export function Arrow({ kind = "forward", size, color }: { kind?: ArrowKind; size: number; color: string }) {
  return <Ionicons name={arrowIcon(kind)} size={size} color={color} />;
}
