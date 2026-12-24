import { useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { colors, spacing, typography } from "../../constants/theme";
import { Button } from "../ui/Button";
import { ScreenHeader } from "../ui/ScreenHeader";
import { TextField } from "../ui/TextField";
import { deleteListing, setListingStatus, updateListing } from "../../lib/supabase/listings";
import { invalidateRemoteListings } from "../../lib/search/service";
import { isSale } from "../../lib/listings/presentation";
import type { Listing } from "../../types";

interface ManageSheetProps {
  /** The listing being managed; the sheet is open while there is one. */
  listing: Listing | null;
  onClose: () => void;
  /** Something was saved, unpublished or deleted: read the list again. */
  onChanged: () => void;
}

/** An owner's controls for one of their homes: edit the text and price, take it offline, delete it. */
export function ManageSheet({ listing, onClose, onChanged }: ManageSheetProps) {
  return (
    <Modal visible={!!listing} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {listing ? <ManageForm key={listing.id} listing={listing} onClose={onClose} onChanged={onChanged} /> : null}
    </Modal>
  );
}

/** "1 200" or "€1,200" → 1200; blank → null. */
const amount = (text: string) => (text.replace(/[^0-9]/g, "") ? Number(text.replace(/[^0-9]/g, "")) : null);
const asText = (value?: number) => (value ? String(value) : "");

function ManageForm({ listing, onClose, onChanged }: { listing: Listing; onClose: () => void; onChanged: () => void }) {
  const sale = isSale(listing);
  const [title, setTitle] = useState(listing.title);
  const [description, setDescription] = useState(listing.description);
  const [price, setPrice] = useState(asText(sale ? listing.price_sale : listing.price_monthly));
  const [deposit, setDeposit] = useState(asText(listing.deposit));
  const [utilities, setUtilities] = useState(asText(listing.utilities_monthly));
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = listing.status === "published";

  async function run(action: () => Promise<string | null>) {
    setBusy(true);
    setError(null);
    const problem = await action();
    setBusy(false);
    if (problem) return setError(problem);
    invalidateRemoteListings();
    onChanged();
    onClose();
  }

  const save = () =>
    run(() =>
      updateListing(listing.id, {
        title: title.trim(),
        description: description.trim(),
        price: amount(price),
        sale,
        deposit: amount(deposit),
        utilities: amount(utilities),
      }),
    );

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <ScreenHeader title="Manage listing" leading="close" onLeading={onClose} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <TextField label="Title" value={title} onChangeText={setTitle} maxLength={120} />
        <TextField label="Description" value={description} onChangeText={setDescription} multiline maxLength={4000} />
        <TextField label={sale ? "Asking price (€)" : "Monthly rent (€)"} value={price} onChangeText={setPrice} keyboardType="number-pad" />
        {!sale ? (
          <>
            <TextField label="Deposit (€)" value={deposit} onChangeText={setDeposit} keyboardType="number-pad" />
            <TextField label="Utilities per month (€)" value={utilities} onChangeText={setUtilities} keyboardType="number-pad" />
          </>
        ) : null}

        {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}

        <Button label="Save changes" variant="dark" loading={busy} disabled={!title.trim() || !description.trim()} onPress={() => void save()} />
        <View style={styles.actions}>
          <Button label="View listing" variant="outline" onPress={() => { onClose(); router.push(`/listing/${listing.id}`); }} />
          <Button
            label={live ? "Unpublish" : "Publish again"}
            variant="outline"
            disabled={busy}
            onPress={() => void run(() => setListingStatus(listing.id, live ? "archived" : "published"))}
          />
          <Button
            label={confirmDelete ? "Delete for good" : "Delete listing"}
            variant="link"
            disabled={busy}
            onPress={() => (confirmDelete ? void run(() => deleteListing(listing)) : setConfirmDelete(true))}
          />
          {confirmDelete ? <Text style={styles.note}>This removes the listing, its photos and its messages. It can’t be undone.</Text> : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  actions: { marginTop: spacing.lg, gap: spacing.sm },
  note: { ...typography.small, color: colors.textSecondary },
  error: { ...typography.small, color: colors.error, marginBottom: spacing.sm },
});
