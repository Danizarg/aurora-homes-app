import { useState } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, spacing, typography } from "../../constants/theme";
import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { ScreenHeader } from "../../components/ui/ScreenHeader";
import { updatePassword } from "../../lib/auth/service";
import { authErrorKey } from "../../lib/auth/errors";
import { useT } from "../../lib/i18n/native";
import { checkNewPassword } from "../../lib/auth/validate";
import { useSession } from "../../lib/auth/session";
import { useLeaveAuth } from "../../lib/auth/useLeaveAuth";

/** Opened by a password-reset link (app/auth/callback has already signed the person in). */
export default function ResetPasswordScreen() {
  const t = useT();
  const session = useSession();
  const leave = useLeaveAuth();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSave() {
    const problem = checkNewPassword(password, confirm);
    if (problem) return setError(problem);
    setLoading(true);
    setError(null);
    try {
      const r = await updatePassword(password);
      if (r.ok) setDone(true);
      else setError(authErrorKey(r.code));
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader title={t("account.reset.title")} leading="close" onLeading={leave} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {done ? (
          <>
            <Text style={styles.success}>{t("account.reset.done")}</Text>
            <Button label={t("common.continue")} onPress={leave} style={{ marginTop: spacing.lg }} />
          </>
        ) : session.status === "signedOut" ? (
          <>
            <Text style={styles.body}>{t("account.reset.openLink")}</Text>
            <Button label={t("app.backToZouza")} onPress={leave} style={{ marginTop: spacing.lg }} />
          </>
        ) : (
          <>
            <TextField label={t("account.reset.new")} value={password} onChangeText={setPassword} secureTextEntry placeholder={t("account.password.rule")} helper={t("account.password.rule")} />
            <TextField label={t("account.reset.repeat")} value={confirm} onChangeText={setConfirm} secureTextEntry placeholder="••••••••" />
            {error ? <Text style={styles.error}>{t(error)}</Text> : null}
            <Button label={t("account.reset.save")} loading={loading} disabled={session.status === "loading"} onPress={handleSave} style={{ marginTop: spacing.md }} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  body: { ...typography.body, color: colors.text },
  success: { ...typography.body, color: colors.success },
  error: { ...typography.small, color: colors.error, marginBottom: spacing.sm },
});
