import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "../../constants/theme";
import { useT } from "../../lib/i18n/native";
import type { VoicePhase } from "../../lib/voice/session";
import type { SpeechToText } from "../../lib/voice/types";
import { PressableScale } from "../ui/PressableScale";
import { VoiceWaves } from "./VoiceWaves";

const MIC = 44;

const phaseText: Record<Exclude<VoicePhase, "off">, string> = {
  starting: "voice.phase.starting",
  listening: "voice.phase.listening",
  hearing: "voice.phase.hearing",
  thinking: "voice.phase.thinking",
  paused: "voice.phase.paused",
  muted: "voice.phase.muted",
};

interface VoiceControlsProps {
  voice: SpeechToText;
  /** Opens voice mode. Called from the person's own tap and nowhere else. */
  onOpen: () => void;
  /** Tapping the microphone while she is speaking: stop her and listen. */
  onInterrupt?: () => void;
  /** The opening button's words; "Talk to Zouza" when left out. */
  openLabel?: string;
  /** Show the problem under the controls. Off where the screen shows it itself. */
  showError?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Voice mode in one row. Closed, it is a single button. Open, it says what the microphone is
 * doing, shows the live sound around it, and always has mute and close next to it: whenever
 * something can be heard, the way to stop it is on screen.
 */
export function VoiceControls({ voice, onOpen, onInterrupt, openLabel, showError = true, style }: VoiceControlsProps) {
  const t = useT();
  const { phase, muted } = voice;
  const live = phase === "listening" || phase === "hearing";

  return (
    <View style={style}>
      {voice.isOpen && phase !== "off" ? (
        <View style={styles.row}>
          <VoiceWaves level={voice.level} size={MIC}>
            <PressableScale
              pressedScale={0.92}
              haptics
              disabled={phase !== "muted" && !(phase === "paused" && onInterrupt)}
              onPress={() => (muted ? voice.setMuted(false) : onInterrupt?.())}
              accessibilityRole="button"
              accessibilityLabel={muted ? t("voice.unmute.a11y") : phase === "paused" ? t("voice.interrupt") : t(phaseText[phase])}
              style={[styles.mic, live ? styles.micLive : muted ? styles.micMuted : styles.micResting]}
            >
              <Ionicons name={muted ? "mic-off" : phase === "paused" ? "volume-high" : "mic"} size={20} color={live || muted ? colors.white : colors.primaryDark} />
            </PressableScale>
          </VoiceWaves>

          <Text style={styles.phase} numberOfLines={2}>
            {voice.partial && live ? voice.partial : t(phaseText[phase])}
          </Text>

          <PressableScale
            pressedScale={0.94}
            haptics
            onPress={() => voice.setMuted(!muted)}
            accessibilityRole="button"
            accessibilityLabel={muted ? t("voice.unmute.a11y") : t("voice.mute.a11y")}
            style={[styles.mute, muted && styles.muteOn]}
          >
            <Ionicons name={muted ? "mic" : "mic-off"} size={16} color={muted ? colors.white : colors.text} />
            <Text style={[styles.muteText, muted && styles.muteTextOn]}>{muted ? t("voice.unmute") : t("voice.mute")}</Text>
          </PressableScale>

          <PressableScale
            pressedScale={0.9}
            haptics
            hitSlop={4}
            onPress={() => void voice.close()}
            accessibilityRole="button"
            accessibilityLabel={t("voice.close")}
            style={styles.close}
          >
            <Ionicons name="close" size={20} color={colors.text} />
          </PressableScale>
        </View>
      ) : voice.available ? (
        <PressableScale pressedScale={0.95} haptics onPress={onOpen} accessibilityRole="button" style={styles.open}>
          <Ionicons name="mic" size={18} color={colors.white} />
          <Text style={styles.openText}>{openLabel ?? t("voice.open")}</Text>
        </PressableScale>
      ) : null}

      {showError && voice.error ? (
        <View style={styles.errorRow} accessibilityRole="alert">
          <Ionicons name={voice.available ? "alert-circle" : "information-circle-outline"} size={14} color={voice.available ? colors.error : colors.textSecondary} />
          <Text style={[styles.errorText, !voice.available && styles.hintText]}>{voice.error}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Overlapping the rings' empty margin keeps the row no taller than its buttons need.
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginVertical: -spacing.sm },
  mic: { width: MIC, height: MIC, borderRadius: MIC / 2, alignItems: "center", justifyContent: "center" },
  micLive: { backgroundColor: colors.primary },
  micMuted: { backgroundColor: colors.textSecondary },
  micResting: { backgroundColor: colors.primaryLight },
  phase: { ...typography.smallMedium, color: colors.text, flex: 1 },
  mute: {
    height: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, borderRadius: radius.pill,
    borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.white,
  },
  muteOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  muteText: { ...typography.smallBold, color: colors.text },
  muteTextOn: { color: colors.white },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.bgSecondary },
  open: {
    alignSelf: "center", minHeight: 44, flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.primary,
    borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 18,
  },
  openText: { ...typography.smallBold, color: colors.white },
  errorRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: spacing.sm },
  errorText: { ...typography.micro, color: colors.error, flexShrink: 1 },
  hintText: { color: colors.textSecondary },
});
