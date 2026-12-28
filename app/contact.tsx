import { useState } from "react";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, typography } from "../constants/theme";
import { Button } from "../components/ui/Button";
import { Chip } from "../components/ui/Chip";
import { TextField } from "../components/ui/TextField";
import { ScreenHeader } from "../components/ui/ScreenHeader";
import { Reveal } from "../components/ui/Reveal";
import { Sentence } from "../components/ui/Sentence";
import { useT } from "../lib/i18n/native";
import type { ContactReason } from "../types";

/** Where Contact Zouza goes. Shown to the user too, so they can write even without a mail app. */
const SUPPORT_EMAIL = "info@zouza.ai";

const reasons: ContactReason[] = ["rent", "list_property", "sell", "buy", "partnership", "support"];

export default function ContactScreen() {
  const t = useT();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [reason, setReason] = useState<ContactReason>("rent");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [noMailApp, setNoMailApp] = useState(false);

  // There is no message service behind this screen yet, so the message goes
  // as an email from the user's own mail app, addressed and filled in for them.
  async function send() {
    const subject = `Zouza: ${t(`contact.${reason}`)}`;
    const body = `${t("contact.name")}: ${name}\n${t("account.email")}: ${email}\n\n${message}`;
    const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    try {
      await Linking.openURL(url);
      setSubmitted(true);
    } catch {
      // No mail app set up on this device: show the address instead.
      setNoMailApp(true);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader title={t("contact.title")} leading="back" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}>
        {submitted ? (
          <Reveal variant="fade" style={styles.successWrap}>
            <Ionicons name="checkmark-circle" size={48} color={colors.success} />
            <Text style={styles.successTitle}>{t("contact.ready")}</Text>
            <Text style={styles.subtitle}>
              {t("contact.ready.body", { to: SUPPORT_EMAIL, email })}
            </Text>
            <Button label={t("contact.home")} variant="dark" style={{ marginTop: spacing.lg, alignSelf: "stretch" }} onPress={() => router.replace("/(tabs)")} />
          </Reveal>
        ) : (
          <>
            <Text style={styles.title}>{t("contact.heading")}</Text>
            <Text style={styles.subtitle}>{t("contact.body")}</Text>

            <TextField label={t("contact.name")} value={name} onChangeText={setName} placeholder={t("contact.name.placeholder")} />
            <TextField label={t("account.email")} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder={t("account.email.placeholder")} />

            <Text style={styles.label}>{t("contact.reason")}</Text>
            <View style={styles.chipRow}>
              {reasons.map((r) => (
                <Chip key={r} label={t(`contact.${r}`)} active={reason === r} onPress={() => setReason(r)} />
              ))}
            </View>

            <TextField label={t("contact.message")} value={message} onChangeText={setMessage} multiline placeholder={t("contact.message.placeholder")} />

            {noMailApp ? (
              <Text style={styles.noMail} accessibilityRole="alert">
                <Sentence text={t("contact.noMail")} parts={{ email: <Text selectable style={styles.address}>{SUPPORT_EMAIL}</Text> }} />
              </Text>
            ) : null}

            <Button label={t("contact.send")} variant="dark" style={{ marginTop: spacing.sm }} onPress={() => void send()} disabled={!name || !email || !message} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  title: { ...typography.h1, color: colors.text },
  subtitle: { ...typography.body, color: colors.textSecondary, marginTop: spacing.sm, marginBottom: spacing.lg },
  label: { ...typography.bodyBold, color: colors.text, marginBottom: spacing.sm },
  chipRow: { flexDirection: "row", flexWrap: "wrap", marginBottom: spacing.sm },
  successWrap: { alignItems: "center", paddingTop: spacing.xxl },
  successTitle: { ...typography.h2, color: colors.text, marginTop: spacing.md },
  noMail: { ...typography.small, lineHeight: 20, color: colors.textSecondary, marginBottom: spacing.sm },
  address: { color: colors.text, fontWeight: "600" },
});
