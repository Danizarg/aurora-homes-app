import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, typography } from "../constants/theme";
import { Card } from "../components/ui/Card";
import { ScreenHeader } from "../components/ui/ScreenHeader";
import { useT } from "../lib/i18n/native";

// Only what is true today. Zouza has no ownership checks yet, so this page
// describes how Zouza works and what to check yourself, not a verification
// process. When verification exists, it can come back here.
const sections: { icon: keyof typeof Ionicons.glyphMap; key: string }[] = [
  { icon: "people-outline", key: "trust.between" },
  { icon: "home-outline", key: "trust.owners" },
  { icon: "chatbubble-ellipses-outline", key: "trust.answers" },
  { icon: "key-outline", key: "trust.paying" },
  { icon: "flag-outline", key: "trust.wrong" },
];

export default function TrustScreen() {
  const t = useT();
  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader leading="back" border={false} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{t("trust.title")}</Text>
        <Text style={styles.subtitle}>{t("trust.subtitle")}</Text>

        {sections.map((s, i) => (
          <View key={s.key} style={[styles.row, i === sections.length - 1 && { borderBottomWidth: 0 }]}>
            <Ionicons name={s.icon} size={26} color={colors.text} style={{ marginTop: 2 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>{t(s.key)}</Text>
              <Text style={styles.rowBody}>{t(`${s.key}.body`)}</Text>
            </View>
          </View>
        ))}

        <Card variant="flat" style={{ marginTop: spacing.lg }}>
          <Text style={styles.rowTitle}>{t("trust.none")}</Text>
          <Text style={styles.rowBody}>
            {t("trust.none.body")}
          </Text>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  title: { ...typography.display, color: colors.text },
  subtitle: { ...typography.body, color: colors.textSecondary, marginTop: spacing.md, marginBottom: spacing.lg },
  row: { flexDirection: "row", gap: spacing.md, paddingVertical: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.divider },
  rowTitle: { ...typography.bodyBold, color: colors.text },
  rowBody: { ...typography.small, lineHeight: 20, color: colors.textSecondary, marginTop: spacing.xs },
});
