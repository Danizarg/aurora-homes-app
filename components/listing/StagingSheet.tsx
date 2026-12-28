import { useState } from "react";
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, motion, radius, spacing, typography } from "../../constants/theme";
import { Button } from "../ui/Button";
import { ScreenHeader } from "../ui/ScreenHeader";
import { TextField } from "../ui/TextField";
import { useT } from "../../lib/i18n/native";
import type { EditablePhoto } from "../../lib/listings/photoSort";
import { publishStagedPhoto } from "../../lib/supabase/listings";
import { stagePhoto, type StageProblem } from "../../lib/supabase/photoAi";
import { deleteStoredPhotos } from "../../lib/supabase/photos";
import type { ImageKind } from "../../types";
import { EditedLabel } from "./EditedLabel";
import { Choice, ownWords } from "./fields";

type Mode = Exclude<ImageKind, "photo">;

const PROBLEM: Record<StageProblem, string> = {
  plan_required: "staging.planRequired",
  limit: "staging.limit",
  unavailable: "staging.unavailable",
  failed: "staging.failed",
  no_consent: "staging.aiOff",
};

interface StagingSheetProps {
  listingId: string;
  /** The saved photo to work from; the sheet is open while there is one. */
  photo: EditablePhoto | null;
  /** Where the published version goes in the gallery. */
  position: number;
  onClose: () => void;
  onPublished: (photo: EditablePhoto) => void;
}

/**
 * An AI-furnished or redesigned version of one photo. The owner sees it next to the original and
 * decides: publish it, with its label, or throw it away. The original always stays.
 */
export function StagingSheet({ photo, ...props }: StagingSheetProps) {
  return (
    <Modal visible={!!photo} animationType="slide" presentationStyle="pageSheet" onRequestClose={props.onClose}>
      {photo ? <StagingForm key={photo.id} photo={photo} {...props} /> : null}
    </Modal>
  );
}

function StagingForm({ listingId, photo, position, onClose, onPublished }: Omit<StagingSheetProps, "photo"> & { photo: EditablePhoto }) {
  const t = useT();
  const [mode, setMode] = useState<Mode>("virtually_staged");
  const [prompt, setPrompt] = useState("");
  // The mode and words that made it are kept with it: the label must fit the image, not the switch.
  const [result, setResult] = useState<{ url: string; kind: Mode; prompt: string } | null>(null);
  const [busy, setBusy] = useState<"create" | "publish" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const forget = (made: typeof result) => made && void deleteStoredPhotos({ urls: [made.url] });

  async function create() {
    setBusy("create");
    setError(null);
    const asked = { kind: mode, prompt: prompt.trim() };
    const made = await stagePhoto({ listingId, imageId: photo.id, prompt: asked.prompt, mode });
    setBusy(null);
    if ("problem" in made) return setError(t(PROBLEM[made.problem]));
    forget(result);
    setResult({ url: made.url, ...asked });
  }

  async function publish() {
    if (!result) return;
    setBusy("publish");
    setError(null);
    const saved = await publishStagedPhoto(listingId, photo, result, position);
    setBusy(null);
    if ("problem" in saved) return setError(saved.problem);
    onPublished(saved.photo);
  }

  function close() {
    if (busy) return;
    forget(result);
    onClose();
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <ScreenHeader title={t("staging.title")} leading="close" onLeading={close} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Choice
          label={t("staging.title")}
          value={mode}
          options={[
            { value: "virtually_staged", label: t("staging.modeStage") },
            { value: "ai_redesigned", label: t("staging.modeRedesign") },
          ]}
          onChange={setMode}
        />
        <TextField label={t("staging.prompt")} value={prompt} onChangeText={setPrompt} placeholder={t("staging.promptPlaceholder")} multiline maxLength={800} style={ownWords} />

        <View style={styles.pair}>
          <View style={styles.side}>
            <Image source={{ uri: photo.uri }} style={styles.image} contentFit="cover" transition={motion.image} />
            <Text style={styles.caption}>{t("staging.original")}</Text>
          </View>
          <View style={styles.side}>
            <View style={styles.image}>
              {result ? <Image source={{ uri: result.url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={motion.image} /> : null}
              {result ? <EditedLabel kind={result.kind} style={styles.label} /> : null}
              {busy === "create" ? (
                <View style={styles.working}>
                  <ActivityIndicator color={colors.text} />
                </View>
              ) : null}
            </View>
            <Text style={styles.caption}>{t("staging.result")}</Text>
          </View>
        </View>

        {busy === "create" ? <Text style={styles.note} accessibilityLiveRegion="polite">{t("staging.working")}</Text> : null}
        {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
        <View style={styles.actions}>
          <Button label={t(result ? "staging.again" : "staging.generate")} variant={result ? "outline" : "dark"} loading={busy === "create"} disabled={busy !== null || prompt.trim().length < 3} onPress={() => void create()} />
          {result ? <Button label={t("staging.publish")} variant="dark" loading={busy === "publish"} disabled={busy !== null} onPress={() => void publish()} /> : null}
          {result ? <Button label={t("staging.discard")} variant="link" disabled={busy !== null} onPress={close} /> : null}
        </View>
        <Text style={styles.note}>{t("staging.labelNote")}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  pair: { flexDirection: "row", gap: spacing.sm + 2, marginBottom: spacing.md },
  side: { flex: 1 },
  image: { width: "100%", aspectRatio: 1, borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.bgSecondary },
  label: { start: spacing.sm, bottom: spacing.sm },
  working: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  caption: { ...typography.micro, color: colors.textSecondary, marginTop: spacing.xs },
  note: { ...typography.micro, color: colors.textSecondary, marginBottom: spacing.md },
  error: { ...typography.small, color: colors.error, marginBottom: spacing.md },
  actions: { gap: spacing.md, marginBottom: spacing.lg },
});
