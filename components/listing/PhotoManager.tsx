import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { colors, spacing, typography } from "../../constants/theme";
import { Button } from "../ui/Button";
import { useT } from "../../lib/i18n/native";
import { canStage, photoLimitFor } from "../../lib/billing/plans";
import { usePlan } from "../../lib/billing/usePlan";
import { applyLabels, isEdited, movePhoto, realPhotoCount, withCover, type EditablePhoto } from "../../lib/listings/photoSort";
import { addPhotos, PhotoUploadError } from "../../lib/supabase/listings";
import { classifyPhotos } from "../../lib/supabase/photoAi";
import { shrinkPhoto } from "../../lib/supabase/photos";
import { FormSection } from "./fields";
import { PhotoGrid } from "./PhotoGrid";
import { StagingSheet } from "./StagingSheet";

interface PhotoManagerProps {
  listingId: string;
  ownerId: string;
  photos: EditablePhoto[];
  onChange: (update: (photos: EditablePhoto[]) => EditablePhoto[]) => void;
  /** Photos added or an AI version published: stored at once, unlike the order, which waits for Save. */
  onStored: (photos: EditablePhoto[]) => void;
  onDragging: (dragging: boolean) => void;
  /** Opens the app's own plans screen. */
  onSeePlans: () => void;
}

/** A saved home's photos: add, order, cover, sorting by Zouza and AI staging. */
export function PhotoManager({ listingId, ownerId, photos, onChange, onStored, onDragging, onSeePlans }: PhotoManagerProps) {
  const t = useT();
  const { plan } = usePlan();
  const max = photoLimitFor(plan);
  const stage = canStage(plan);
  const count = realPhotoCount(photos);
  const [busy, setBusy] = useState<"adding" | "sorting" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [staging, setStaging] = useState<EditablePhoto | null>(null);
  const [locked, setLocked] = useState(false);

  async function add() {
    const room = max - count;
    if (busy) return;
    if (room <= 0) return setNote(t("photos.limitReached", { max }));
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: room, quality: 1 });
    if (picked.canceled) return;
    setBusy("adding");
    setNote(null);
    try {
      const uris: string[] = [];
      for (const a of picked.assets.slice(0, room)) uris.push(await shrinkPhoto(a.uri, a.width, a.height));
      onStored(await addPhotos(ownerId, listingId, uris, photos));
    } catch (e) {
      setNote(e instanceof PhotoUploadError ? e.message : t("photos.notSaved"));
    } finally {
      setBusy(null);
    }
  }

  async function sort() {
    setBusy("sorting");
    // Rooms the owner named stay; everything else is looked at.
    const labels = await classifyPhotos(photos.filter((p) => p.category_source !== "owner"), true);
    onChange((now) => applyLabels(now, labels, { ordered: labels.size === 0, pickedCover: now.some((p) => p.cover) }));
    setBusy(null);
  }

  return (
    <FormSection title={t("photos.title")} hint={t("photos.limit", { count, max })}>
      <View style={styles.actions}>
        <Button label={busy === "sorting" ? t("photos.sorting") : t("photos.sortNow")} variant="outline" size="sm" disabled={busy !== null || photos.length < 2} onPress={() => void sort()} />
      </View>
      {note ? <Text style={styles.note} accessibilityRole="alert">{note}</Text> : null}
      <Text style={styles.hint}>{t("photos.longPressHint")}</Text>
      <PhotoGrid
        photos={photos}
        onChange={(next) => onChange(() => next)}
        onAdd={busy ? undefined : () => void add()}
        onDragging={onDragging}
        extra={(p) =>
          isEdited(p) ? null : (
            <Button
              label={stage ? t("staging.button") : `${t("staging.button")} · Pro`}
              icon={stage ? "color-wand-outline" : "lock-closed-outline"}
              variant="link"
              onPress={() => (stage ? setStaging(p) : setLocked(true))}
            />
          )
        }
      />
      {locked ? (
        <View style={styles.locked}>
          <Text style={styles.note}>{t("staging.planRequired")}</Text>
          <Button label={t("staging.seePlans")} variant="dark" size="sm" onPress={onSeePlans} style={styles.plans} />
        </View>
      ) : null}
      {photos.some((p) => p.category) ? <Text style={styles.hint}>{t("photos.categoryNote")}</Text> : null}

      <StagingSheet
        listingId={listingId}
        photo={staging}
        position={photos.length}
        onClose={() => setStaging(null)}
        onPublished={(made) => {
          const original = staging?.id;
          setStaging(null);
          onStored([made]);
          // Next to the photo it was made from; the order is stored with Save.
          onChange((now) => withCover(movePhoto(now, now.findIndex((p) => p.id === made.id), now.findIndex((p) => p.id === original) + 1)));
        }}
      />
    </FormSection>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", marginBottom: spacing.sm },
  note: { ...typography.small, color: colors.text, marginBottom: spacing.sm },
  hint: { ...typography.micro, color: colors.textSecondary, marginBottom: spacing.md },
  locked: { marginBottom: spacing.md },
  plans: { alignSelf: "flex-start" },
});
