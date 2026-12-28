import { useState } from "react";
import { FlatList, Modal, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { reloadAppAsync } from "expo";
import { Ionicons } from "@expo/vector-icons";
import { Button } from "../../components/ui/Button";
import { PressableScale } from "../../components/ui/PressableScale";
import { ScreenHeader } from "../../components/ui/ScreenHeader";
import { colors, spacing, typography } from "../../constants/theme";
import { haptic } from "../ui/haptics";
import { needsRestart } from "./direction";
import { LOCALES, localeName, useLocale, useT } from "./native";

/**
 * The language row for a settings screen, with the list behind it: every language by its own name.
 * Texts change at once. Between a left-to-right and a right-to-left language the layout only turns
 * around when the app starts, so the row says so and offers the restart.
 */
export function LanguagePicker({ style }: { style?: StyleProp<ViewStyle> }) {
  const t = useT();
  const { locale, setLocale } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <View style={style}>
      <PressableScale
        pressedScale={0.98}
        accessibilityRole="button"
        accessibilityLabel={`${t("common.language")}: ${localeName(locale)}`}
        onPress={() => setOpen(true)}
        style={styles.row}
      >
        <Ionicons name="globe-outline" size={24} color={colors.text} />
        <Text style={styles.label}>{t("common.language")}</Text>
        <Text style={styles.value}>{localeName(locale)}</Text>
      </PressableScale>
      <RestartNote />

      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={styles.sheet} edges={["top", "bottom"]}>
          <ScreenHeader title={t("common.language")} leading="close" onLeading={() => setOpen(false)} />
          <FlatList
            data={LOCALES}
            keyExtractor={(l) => l.code}
            contentContainerStyle={styles.list}
            renderItem={({ item }) => {
              const on = item.code === locale;
              return (
                <PressableScale
                  pressedScale={0.98}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={item.name}
                  accessibilityLanguage={item.code}
                  onPress={() => {
                    haptic.select();
                    setLocale(item.code);
                    setOpen(false);
                  }}
                  style={styles.option}
                >
                  <Text style={[styles.optionText, on && styles.optionOn]}>{item.name}</Text>
                  {on ? <Ionicons name="checkmark" size={22} color={colors.primary} /> : null}
                </PressableScale>
              );
            }}
          />
        </SafeAreaView>
      </Modal>
    </View>
  );
}

function RestartNote() {
  const t = useT();
  const { locale } = useLocale();
  if (!needsRestart(locale)) return null;
  return (
    <View style={styles.note} accessibilityRole="alert">
      <Text style={styles.noteText}>{t("language.restart")}</Text>
      <Button label={t("language.restartNow")} variant="outline" size="sm" onPress={() => void reloadAppAsync("language direction")} style={styles.restart} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: spacing.md },
  label: { ...typography.body, color: colors.text, flex: 1 },
  value: { ...typography.small, color: colors.textSecondary },
  sheet: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  option: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: colors.divider },
  optionText: { ...typography.body, color: colors.text },
  optionOn: { fontWeight: "600" },
  note: { paddingBottom: spacing.md },
  noteText: { ...typography.small, color: colors.textSecondary },
  restart: { alignSelf: "flex-start", marginTop: spacing.sm },
});
