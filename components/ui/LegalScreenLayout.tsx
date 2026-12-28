import { Linking, ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, spacing, typography } from "../../constants/theme";
import { useLocale, useT } from "../../lib/i18n/native";
import { Button } from "./Button";
import { ScreenHeader } from "./ScreenHeader";

interface LegalScreenLayoutProps {
  title: string;
  paragraphs: string[];
  /** Where the full, binding document lives. zouza.ai holds the one copy. */
  url?: string;
}

export function LegalScreenLayout({ title, paragraphs, url }: LegalScreenLayoutProps) {
  const t = useT();
  const { locale } = useLocale();
  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader leading="back" border={false} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{title}</Text>
        {locale === "en" ? null : <Text style={styles.english}>{t("app.english")}</Text>}
        {paragraphs.map((p, i) => (
          <Text key={i} style={styles.paragraph}>{p}</Text>
        ))}
        {url ? <Button label={t("legal.full")} variant="dark" onPress={() => void Linking.openURL(url)} style={{ marginTop: spacing.sm }} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  title: { ...typography.display, color: colors.text, marginBottom: spacing.lg },
  english: { ...typography.small, color: colors.textSecondary, marginBottom: spacing.md },
  paragraph: { ...typography.body, color: colors.text, marginBottom: spacing.md },
});
