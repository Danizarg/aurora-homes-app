import type { PropsWithChildren } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, type SharedValue } from "react-native-reanimated";
import { colors } from "../../constants/theme";

const RINGS = [0, 1, 2] as const;

/**
 * Sound waves around the microphone, drawn from the level the microphone reports and from
 * nothing else: they lie flat in silence, spread with the voice and stop when it stops. The
 * outer rings need a louder voice to appear. With reduced motion the rings keep their size
 * and only grow stronger or fainter.
 */
export function VoiceWaves({ level, size, children }: PropsWithChildren<{ level: SharedValue<number>; size: number }>) {
  return (
    <View style={[styles.wrap, { width: size * 1.9, height: size * 1.9 }]}>
      {RINGS.map((ring) => (
        <Ring key={ring} ring={ring} level={level} size={size} />
      ))}
      {children}
    </View>
  );
}

function Ring({ ring, level, size }: { ring: (typeof RINGS)[number]; level: SharedValue<number>; size: number }) {
  const still = useReducedMotion();
  const style = useAnimatedStyle(() => {
    const threshold = ring * 0.18;
    const share = Math.max(0, (level.get() - threshold) / (1 - threshold));
    const full = 1 + (ring + 1) * 0.28;
    return {
      opacity: Math.min(1, share * 2.2) * (0.5 - ring * 0.12),
      transform: [{ scale: still ? full : 1 + (full - 1) * Math.min(1, share * 1.25) }],
    };
  });
  return <Animated.View pointerEvents="none" style={[styles.ring, { width: size, height: size, borderRadius: size / 2 }, style]} />;
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute", backgroundColor: colors.primary },
});
