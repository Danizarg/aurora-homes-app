import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { brand, colors, shadow } from "../../constants/theme";
import { ZMark } from "../brand/ZMark";
import { PressableScale } from "../ui/PressableScale";
import { useT } from "../../lib/i18n/native";
import type { SuzaState } from "../../lib/suza/useSuza";

interface SuzaOrbProps {
  state: SuzaState;
  onPress: () => void;
  size?: number;
}

/**
 * The persistent assistant control: a soft gradient orb with the Z mark.
 * Idle breathes slowly, thinking shimmers, speaking pulses quick and gentle.
 * It never shows listening: voice mode closes with the panel, where the live
 * waves are (VoiceControls). With reduced motion it stands still.
 */
export function SuzaOrb({ state, onPress, size = 60 }: SuzaOrbProps) {
  const t = useT();
  const still = useReducedMotion();
  const breathe = useSharedValue(1);

  useEffect(() => {
    if (still) breathe.set(1);
    else if (state === "speaking") breathe.set(withRepeat(withSequence(withTiming(1.1, { duration: 260 }), withTiming(0.96, { duration: 260 })), -1));
    else if (state === "thinking") breathe.set(withRepeat(withSequence(withTiming(0.94, { duration: 400 }), withTiming(1.02, { duration: 400 })), -1));
    else breathe.set(withRepeat(withSequence(withTiming(1.03, { duration: 1800, easing: Easing.inOut(Easing.sin) }), withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.sin) })), -1));
  }, [state, still, breathe]);

  const orbStyle = useAnimatedStyle(() => ({ transform: [{ scale: breathe.get() }] }));

  return (
    <View style={[styles.wrap, { width: size * 2, height: size * 2 }]} pointerEvents="box-none">
      <PressableScale pressedScale={0.92} haptics onPress={onPress} accessibilityRole="button" accessibilityLabel={t("voice.openPanel")} style={[styles.orb, { width: size, height: size, borderRadius: size / 2 }]}>
        <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: size / 2, overflow: "hidden" }, orbStyle]}>
          <LinearGradient colors={[...brand.gradient]} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />
          <View style={styles.sheen} />
        </Animated.View>
        <ZMark size={size * 0.42} color={colors.white} />
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", justifyContent: "center" },
  orb: { alignItems: "center", justifyContent: "center", ...shadow.card, shadowColor: brand.primary, shadowOpacity: 0.35 },
  sheen: { position: "absolute", top: -10, left: -10, width: 46, height: 46, borderRadius: 23, backgroundColor: "rgba(255,255,255,0.22)" },
});
