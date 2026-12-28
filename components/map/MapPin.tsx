import { StyleSheet, Text, View } from "react-native";
import { colors, radius, shadow, typography } from "../../constants/theme";
import { PIN, PIN_SELECTED, type PinKind } from "../../lib/map/markers";

/**
 * A map label with a pointer right below it. The view's bottom centre is the pointer's tip,
 * so maps anchor it there (see pinAnchor) and the tip is the exact spot. The selected one is
 * drawn larger instead of scaled: scaling would move the tip off its place.
 */
export function MapPin({ kind, label }: { kind: PinKind; label: string }) {
  const size = kind === "price" ? PIN : PIN_SELECTED;
  const fill = fills[kind];
  return (
    <View style={styles.wrap}>
      <View style={[styles.label, { height: size.pill, minWidth: size.pill + 8 }, kind === "price" ? styles.price : { backgroundColor: fill, borderColor: colors.white, borderWidth: 2 }]}>
        <Text style={[styles.text, kind === "selected" && styles.textSelected]} numberOfLines={1}>{label}</Text>
      </View>
      <View style={[styles.pointer, { borderTopColor: fill, borderTopWidth: size.pointer, borderLeftWidth: size.pointer * 0.85, borderRightWidth: size.pointer * 0.85 }]} />
    </View>
  );
}

const fills: Record<PinKind, string> = { price: colors.primary, selected: colors.primary, cluster: colors.accent };

const styles = StyleSheet.create({
  wrap: { alignItems: "center" },
  label: { borderRadius: radius.pill, paddingHorizontal: 10, alignItems: "center", justifyContent: "center", ...shadow.float },
  price: { backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.primary },
  text: { ...typography.smallBold, color: colors.text },
  textSelected: { color: colors.white },
  pointer: { width: 0, height: 0, marginTop: -1, borderLeftColor: "transparent", borderRightColor: "transparent" },
});
