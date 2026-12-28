import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { colors, spacing, typography } from "../../constants/theme";
import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { ScreenHeader } from "../../components/ui/ScreenHeader";
import { resendConfirmation, signUp } from "../../lib/auth/service";
import { authErrorKey } from "../../lib/auth/errors";
import { useT } from "../../lib/i18n/native";
import { Sentence } from "../../components/ui/Sentence";
import { checkSignup, normalizeEmail } from "../../lib/auth/validate";
import { useLeaveAuth } from "../../lib/auth/useLeaveAuth";

export default function SignupScreen() {
  const t = useT();
  const leave = useLeaveAuth();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function handleSignup() {
    const problem = checkSignup({ fullName, email, password });
    if (problem) return setError(problem);
    setLoading(true);
    setError(null);
    try {
      const result = await signUp(fullName, email, password);
      if (!result.ok) setError(authErrorKey(result.code));
      else if (result.needsConfirmation) setSentTo(normalizeEmail(email));
      else leave();
    } finally {
      setLoading(false);
    }
  }

  if (sentTo) return <CheckEmail email={sentTo} />;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader title={t("account.signup.title")} leading="back" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}>
        <TextField label={t("account.name")} value={fullName} onChangeText={setFullName} autoComplete="name" textContentType="name" placeholder={t("account.name.placeholder")} />
        <TextField label={t("account.email")} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" textContentType="emailAddress" keyboardType="email-address" placeholder={t("account.email.placeholder")} helper={t("account.signup.emailHelp")} />
        <TextField label={t("account.password")} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" placeholder={t("account.password.rule")} helper={t("account.password.rule")} />

        {error ? <Text style={styles.error}>{t(error)}</Text> : null}

        <Text style={styles.terms}>
          <Sentence
            text={t("account.signup.terms")}
            parts={{
              terms: (
                <Text style={styles.termsLink} accessibilityRole="link" onPress={() => router.push("/legal/terms")}>
                  {t("account.signup.terms.link")}
                </Text>
              ),
              privacy: (
                <Text style={styles.termsLink} accessibilityRole="link" onPress={() => router.push("/legal/privacy")}>
                  {t("account.signup.privacy.link")}
                </Text>
              ),
            }}
          />
        </Text>

        <Button label={t("account.signup.agree")} loading={loading} onPress={handleSignup} style={{ marginTop: spacing.md }} />

        <Pressable onPress={() => router.replace("/auth/login")} style={{ marginTop: spacing.lg, alignSelf: "center" }}>
          <Text style={styles.link}>{t("account.signup.have")}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Shown after sign-up while the confirmation email is on its way. Its link opens app/auth/callback. */
function CheckEmail({ email }: { email: string }) {
  const t = useT();
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function handleResend() {
    setSending(true);
    setNote(null);
    try {
      const r = await resendConfirmation(email);
      setNote(r.ok ? "account.sent" : authErrorKey(r.code));
    } finally {
      setSending(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader title={t("account.check")} leading="back" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.heading}>{t("account.check")}</Text>
        <Text style={styles.body}>{t("account.check.body", { email })}</Text>
        <Button label={t("account.check.resend")} variant="outline" loading={sending} onPress={handleResend} style={{ marginTop: spacing.lg }} />
        {note ? <Text style={styles.note}>{t(note)}</Text> : null}
        <Pressable onPress={() => router.replace("/auth/login")} style={{ marginTop: spacing.lg, alignSelf: "center" }}>
          <Text style={styles.link}>{t("account.backToLogin")}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  heading: { ...typography.h2, color: colors.text, marginBottom: spacing.md },
  body: { ...typography.body, color: colors.text },
  note: { ...typography.small, color: colors.textSecondary, marginTop: spacing.sm },
  error: { ...typography.small, color: colors.error, marginBottom: spacing.sm },
  terms: { ...typography.micro, lineHeight: 18, color: colors.textSecondary, marginTop: spacing.sm },
  termsLink: { color: colors.text, textDecorationLine: "underline" },
  link: { ...typography.smallBold, color: colors.text, textDecorationLine: "underline" },
});
