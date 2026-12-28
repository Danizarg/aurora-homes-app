import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { colors, motion, radius, spacing, typography } from "../../constants/theme";
import { Button } from "../ui/Button";
import { useT } from "../../lib/i18n/native";
import { openUrl } from "../../lib/geo/travel";
import { editOnWeb } from "../../lib/listings/webLinks";
import { shrinkPhoto } from "../../lib/supabase/photos";
import { FormSection, useRow } from "./fields";

interface FloorPlanFieldProps {
  /** The plan's address: on the phone until it is saved, then ours. */
  uri: string | null;
  onChange: (uri: string | null) => void;
  /** Set once this very plan is stored: only then can its 3D view be made on the website. */
  savedListingId?: string;
}

/** The floor plan, under the photos: add, look at, replace or remove one image. */
export function FloorPlanField({ uri, onChange, savedListingId }: FloorPlanFieldProps) {
  const t = useT();
  const row = useRow();
  const [busy, setBusy] = useState(false);

  async function pick() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
    const image = picked.canceled ? null : picked.assets[0];
    if (!image) return;
    setBusy(true);
    onChange(await shrinkPhoto(image.uri, image.width, image.height));
    setBusy(false);
  }

  return (
    <FormSection title={t("plan.title")} hint={t("plan.appHint")}>
      {uri ? <Image source={{ uri }} style={styles.plan} contentFit="contain" transition={motion.image} accessibilityLabel={t("plan.original")} /> : null}
      <View style={[styles.actions, row]}>
        <Button label={t(uri ? "plan.replace" : "plan.upload")} icon="document-outline" variant="outline" size="sm" loading={busy} onPress={() => void pick()} />
        {uri ? <Button label={t("plan.remove")} variant="link" disabled={busy} onPress={() => onChange(null)} /> : null}
      </View>
      {uri && savedListingId ? <PlanOnWeb listingId={savedListingId} /> : uri ? <Text style={styles.note}>{t("plan.webNoteLater")}</Text> : null}
    </FormSection>
  );
}

/** The way to the 3D view, saying plainly that it is made on the website. */
export function PlanOnWeb({ listingId }: { listingId: string }) {
  const t = useT();
  return (
    <View style={styles.web}>
      <Text style={styles.note}>{t("plan.webNote")}</Text>
      <Button label={t("plan.createOnWeb")} icon="open-outline" variant="outline" size="sm" onPress={() => void openUrl(editOnWeb(listingId))} style={styles.open} />
    </View>
  );
}

const styles = StyleSheet.create({
  plan: { width: "100%", aspectRatio: 4 / 3, borderRadius: radius.sm, backgroundColor: colors.bgSecondary, marginBottom: spacing.md },
  actions: { alignItems: "center", gap: spacing.md, flexWrap: "wrap" },
  note: { ...typography.small, color: colors.textSecondary, marginTop: spacing.md },
  web: { alignSelf: "stretch" },
  open: { alignSelf: "flex-start", marginTop: spacing.sm },
});
