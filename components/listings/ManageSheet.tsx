import { useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { colors, spacing, typography } from "../../constants/theme";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { ScreenHeader } from "../ui/ScreenHeader";
import { TextField } from "../ui/TextField";
import { BlockersNotice, ConfirmationsPanel } from "../listing/ConfirmationsPanel";
import { DetailsEditor } from "../listing/DetailsEditor";
import { AmountField, ownWords } from "../listing/fields";
import { ListerChoice } from "../listing/ListerChoice";
import { FloorPlanField } from "../listing/FloorPlanField";
import { PhotoManager } from "../listing/PhotoManager";
import { useT } from "../../lib/i18n/native";
import { deleteListing, saveFloorPlan, savePhotos, setListingStatus, updateListing } from "../../lib/supabase/listings";
import { invalidateRemoteListings } from "../../lib/search/service";
import type { Confirmation } from "../../lib/listings/details";
import { evaluate, patchFromAnswer, type DetailsValue } from "../../lib/listings/draft";
import { columnsFor, contextFor, detailsFromListing, respond } from "../../lib/listings/edit";
import type { EditablePhoto } from "../../lib/listings/photoSort";
import { isSale } from "../../lib/listings/presentation";
import type { ListingUpdate } from "../../lib/supabase/listingRow";
import type { Listing, ListingImage } from "../../types";

interface ManageSheetProps {
  /** The listing being managed; the sheet is open while there is one. */
  listing: Listing | null;
  onClose: () => void;
  /** Something was saved, unpublished or deleted: read the list again. */
  onChanged: () => void;
}

/** An owner's controls for one of their homes, live or draft: edit everything, answer Zouza's questions, publish, delete. */
export function ManageSheet({ listing, onClose, onChanged }: ManageSheetProps) {
  return (
    <Modal visible={!!listing} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {listing ? <ManageForm key={listing.id} listing={listing} onClose={onClose} onChanged={onChanged} /> : null}
    </Modal>
  );
}

const editable = (img: ListingImage): EditablePhoto => ({
  id: img.id,
  uri: img.uri,
  category: img.category,
  category_source: img.category_source,
  cover: img.is_cover,
  kind: img.kind,
  source_image_id: img.source_image_id,
});

function ManageForm({ listing, onClose, onChanged }: { listing: Listing; onClose: () => void; onChanged: () => void }) {
  const t = useT();
  const sale = isSale(listing);
  const live = listing.status === "published";
  const [title, setTitle] = useState(listing.title);
  const [description, setDescription] = useState(listing.description);
  const [price, setPrice] = useState<number | null>((sale ? listing.price_sale : listing.price_monthly) ?? null);
  // Facts an answer to one of Zouza's questions can correct.
  const [facts, setFacts] = useState({
    bedrooms: listing.bedrooms,
    bathrooms: listing.bathrooms,
    size_m2: listing.size_m2,
    furnished: listing.furnished,
    pets_allowed: listing.pets_allowed,
  });
  const [lister, setLister] = useState<"owner" | "agent">(listing.lister_type ?? "owner");
  const [details, setDetails] = useState<DetailsValue>(() => detailsFromListing(listing));
  // In the stored order; the listing itself puts the cover first.
  const [photos, setPhotos] = useState<EditablePhoto[]>(() => [...listing.images].sort((a, b) => a.position - b.position).map(editable));
  const [stored, setStored] = useState<ListingImage[]>(listing.images);
  const storedPlan = listing.floor_plan_url ?? null;
  // The plan as stored, and as it stands in the form.
  const [planStored, setPlanStored] = useState(storedPlan);
  const [plan, setPlan] = useState(storedPlan);
  const [busy, setBusy] = useState<"save" | "publish" | "other" | null>(null);
  const [dragging, setDragging] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const ctx = contextFor({ ...listing, ...facts, description, price_monthly: sale ? undefined : (price ?? undefined) });
  const { amenities, confirmations, blockers } = evaluate(details, ctx);

  function answer(c: Confirmation) {
    const patch = c.status === "confirmed" && c.answer ? patchFromAnswer(c.key, c.answer) : null;
    if (patch) setFacts((f) => ({ ...f, ...patch }));
    setDetails((d) => respond(d, c));
  }

  function changed() {
    invalidateRemoteListings();
    onChanged();
  }

  async function save(publish: boolean) {
    setBusy(publish ? "publish" : "save");
    setMessage(null);
    let newPlan = false;
    // Photos first: a home must not go live in an order its owner has already changed.
    const gallery = await savePhotos(listing.id, stored, photos);
    if (gallery === "failed") {
      setBusy(null);
      return setMessage({ ok: false, text: t("photos.notSaved") });
    }
    setStored(photos.map(({ cover, ...p }, i) => ({ ...p, listing_id: listing.id, position: i, is_cover: cover })));
    if (plan !== planStored) {
      const outcome = await saveFloorPlan(listing.id, plan, planStored);
      if (outcome !== "saved") {
        setBusy(null);
        return setMessage({ ok: false, text: t("plan.saveFailed") });
      }
      setPlanStored(plan);
      newPlan = plan !== null;
    }
    const result = await updateListing(listing.id, {
      title: title.trim(),
      description: description.trim(),
      ...facts,
      ...(sale ? { price_sale: price } : { price_monthly: price }),
      ...columnsFor(details, ctx, ""),
      // The language it was written in was recorded when it was written, or isn't known.
      source_language: listing.source_language ?? null,
      lister_type: lister,
      ...(publish ? { status: "published" } : {}),
    } as unknown as ListingUpdate);
    setBusy(null);
    if ("problem" in result) return setMessage({ ok: false, text: result.blocker ? t(`publish.blocked.${result.blocker}`) : (result.problem ?? "") });
    changed();
    if (result.detailsDropped) return setMessage({ ok: false, text: t("details.notStored") });
    if (gallery === "unsupported") return setMessage({ ok: false, text: t("photos.notSaved") });
    if (gallery === "order-only" && photos.some((p) => p.cover)) return setMessage({ ok: true, text: t("photos.coverNotSaved") });
    // A new plan can now get its 3D view, so the sheet stays open to offer it.
    if (newPlan) return setMessage({ ok: true, text: t("listing.saved") });
    onClose();
  }

  async function run(action: () => Promise<string | null>) {
    setBusy("other");
    setMessage(null);
    const problem = await action();
    setBusy(null);
    if (problem) return setMessage({ ok: false, text: problem });
    changed();
    onClose();
  }

  const complete = !!title.trim() && !!description.trim() && !!price;
  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <ScreenHeader title={t("listing.edit")} leading="close" onLeading={onClose} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets scrollEnabled={!dragging}>
        {listing.status === "draft" ? <Badge label={t("draft.badge")} tone="muted" style={styles.draft} /> : null}
        {!live ? <BlockersNotice blockers={blockers} /> : null}
        <ConfirmationsPanel confirmations={confirmations} onRespond={answer} />

        <TextField label={t("edit.title")} value={title} onChangeText={setTitle} maxLength={120} style={ownWords} />
        <TextField label={t("edit.description")} value={description} onChangeText={setDescription} multiline maxLength={4000} style={ownWords} />
        {sale ? <AmountField label={`${t("home.askingPrice")}, ${details.currency}`} value={price} onChange={setPrice} /> : null}

        <ListerChoice value={lister} onChange={setLister} recheck={listing.verified_property || !!listing.verified_authorization} />

        <PhotoManager
          listingId={listing.id}
          ownerId={listing.owner_id}
          photos={photos}
          onChange={setPhotos}
          onStored={(added) => {
            setPhotos((all) => [...all, ...added]);
            setStored((all) => [...all, ...added.map((p, i) => ({ id: p.id, uri: p.uri, kind: p.kind, listing_id: listing.id, position: all.length + i }))]);
            changed();
          }}
          onDragging={setDragging}
          onSeePlans={() => {
            onClose();
            router.push("/plans");
          }}
        />

        <FloorPlanField uri={plan} onChange={setPlan} savedListingId={plan === planStored ? listing.id : undefined} />

        <DetailsEditor value={details} onChange={setDetails} mode={listing.mode} rent={sale ? null : price} onRentChange={setPrice} amenities={amenities} />

        {!live ? <BlockersNotice blockers={blockers} /> : null}
        {message ? <Text style={message.ok ? styles.note : styles.error} accessibilityRole="alert">{message.text}</Text> : null}

        {!live ? <Button label={t("listing.publish")} loading={busy === "publish"} disabled={busy !== null || !complete || blockers.length > 0} onPress={() => void save(true)} style={styles.publish} /> : null}
        <Button
          label={t(listing.status === "draft" ? "draft.save" : "common.save")}
          variant={live ? "dark" : "outline"}
          loading={busy === "save"}
          disabled={busy !== null || (live && (!title.trim() || !description.trim()))}
          onPress={() => void save(false)}
        />
        <View style={styles.actions}>
          <Button label={t("edit.view")} variant="outline" onPress={() => { onClose(); router.push(`/listing/${listing.id}`); }} />
          {live ? <Button label={t("edit.unpublish")} variant="outline" disabled={busy !== null} onPress={() => void run(() => setListingStatus(listing.id, "archived"))} /> : null}
          <Button
            label={t(confirmDelete ? "edit.deleteForGood" : "edit.delete")}
            variant="link"
            disabled={busy !== null}
            onPress={() => (confirmDelete ? void run(() => deleteListing({ ...listing, images: stored })) : setConfirmDelete(true))}
          />
          {confirmDelete ? <Text style={styles.note}>{t("edit.deleteNote")}</Text> : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  draft: { marginBottom: spacing.md },
  publish: { marginBottom: spacing.sm },
  actions: { marginTop: spacing.lg, gap: spacing.sm },
  note: { ...typography.small, color: colors.textSecondary, marginBottom: spacing.sm },
  error: { ...typography.small, color: colors.error, marginBottom: spacing.sm },
});
