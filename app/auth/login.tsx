import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "../../constants/theme";
import { Button } from "../../components/ui/Button";
import { ScreenHeader } from "../../components/ui/ScreenHeader";
import { resendConfirmation, signIn } from "../../lib/auth/service";
import { authErrorKey } from "../../lib/auth/errors";
import { useT } from "../../lib/i18n/native";
import { Sentence } from "../../components/ui/Sentence";
import { arrowIcon } from "../../components/ui/Arrow";
import { checkLogin } from "../../lib/auth/validate";
import { useLeaveAuth } from "../../lib/auth/useLeaveAuth";

/** Airbnb "Log in or sign up" sheet: centered title, grouped inputs, gradient Continue, "or" divider, outline alternatives. */
export default function LoginScreen() {
  const t = useT();
  const leave = useLeaveAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ code: string | null; key: string } | null>(null);
  const [resend, setResend] = useState<"idle" | "sending" | "sent">("idle");

  async function handleLogin() {
    const problem = checkLogin(email, password);
    if (problem) return setError({ code: null, key: problem });
    setLoading(true);
    setError(null);
    setResend("idle");
    try {
      const result = await signIn(email, password);
      if (result.ok) leave();
      else setError({ code: result.code, key: authErrorKey(result.code) });
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    setResend("sending");
    const r = await resendConfirmation(email);
    if (r.ok) setResend("sent");
    else {
      setResend("idle");
      setError({ code: r.code, key: authErrorKey(r.code) });
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader title={t("account.login.title")} leading="close" onLeading={leave} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{t("account.welcome")}</Text>

        <View style={styles.group}>
          <View style={[styles.field, styles.fieldTop]}>
            <Text style={styles.fieldLabel}>{t("account.email")}</Text>
            <TextInput style={styles.input} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" textContentType="emailAddress" keyboardType="email-address" placeholder={t("account.email.placeholder")} placeholderTextColor={colors.textTertiary} />
          </View>
          <View style={[styles.field, styles.fieldBottom]}>
            <Text style={styles.fieldLabel}>{t("account.password")}</Text>
            <TextInput style={styles.input} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" placeholder="••••••••" placeholderTextColor={colors.textTertiary} />
          </View>
        </View>
        <Text style={styles.hint}>{t("account.login.hint")}</Text>
        {error ? <Text style={styles.error}>{t(error.key)}</Text> : null}
        {error?.code === "email_not_confirmed" ? (
          resend === "sent" ? (
            <Text style={styles.hint}>{t("account.sentInbox")}</Text>
          ) : (
            <Pressable onPress={handleResend} disabled={resend === "sending"} accessibilityRole="button" style={{ marginTop: spacing.sm, alignSelf: "flex-start" }}>
              <Text style={styles.link}>{t(resend === "sending" ? "account.sending" : "account.resend")}</Text>
            </Pressable>
          )
        ) : null}

        <Button label={t("common.continue")} loading={loading} onPress={handleLogin} style={{ marginTop: spacing.lg }} />

        <View style={styles.orRow}>
          <View style={styles.orLine} />
          <Text style={styles.orText}>{t("app.or")}</Text>
          <View style={styles.orLine} />
        </View>

        <Button label={t("account.create")} variant="outline" icon="person-add-outline" onPress={() => router.push("/auth/signup")} />
        <Button label={t("account.without")} variant="outline" icon={arrowIcon("go")} style={{ marginTop: spacing.md }} onPress={leave} />

        <Pressable onPress={() => router.push("/auth/forgot-password")} style={{ marginTop: spacing.xl, alignSelf: "center" }}>
          <Text style={styles.link}>{t("account.forgot")}</Text>
        </Pressable>

        <View style={styles.footnote}>
          <Ionicons name="lock-closed-outline" size={14} color={colors.textSecondary} />
          <Text style={styles.footnoteText}>
            <Sentence
              text={t("account.data")}
              parts={{
                privacy: (
                  <Text style={styles.footnoteLink} accessibilityRole="link" onPress={() => router.push("/legal/privacy")}>
                    {t("account.data.link")}
                  </Text>
                ),
              }}
            />
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  title: { ...typography.h2, color: colors.text, marginBottom: spacing.lg },
  group: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.white },
  field: { paddingHorizontal: spacing.md, paddingVertical: 10, minHeight: 56, justifyContent: "center" },
  fieldTop: { borderBottomWidth: 1, borderBottomColor: colors.border },
  fieldBottom: {},
  fieldLabel: { ...typography.micro, color: colors.textSecondary },
  input: { ...typography.body, color: colors.text, paddingVertical: 0, marginTop: 2 },
  hint: { ...typography.micro, color: colors.textSecondary, marginTop: spacing.sm },
  error: { ...typography.small, color: colors.error, marginTop: spacing.sm },
  orRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginVertical: spacing.lg },
  orLine: { flex: 1, height: 1, backgroundColor: colors.divider },
  orText: { ...typography.micro, color: colors.text },
  link: { ...typography.smallBold, color: colors.text, textDecorationLine: "underline" },
  footnote: { flexDirection: "row", alignItems: "center", gap: spacing.xs, marginTop: spacing.xl, justifyContent: "center" },
  footnoteText: { ...typography.micro, color: colors.textSecondary },
  footnoteLink: { color: colors.text, textDecorationLine: "underline" },
});
