// Real Supabase-backed reads/writes for listings, used once
// EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY are configured
// (see lib/supabase/client.ts). Falls back to no-ops when not configured —
// callers should check `isSupabaseConfigured` first.
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";
import { supabase } from "./client";
import { fromListingRow, toImageInserts, toListingInsert, withoutImageDetails, writesToTry, type ImageInsert, type ListingRow, type ListingUpdate } from "./listingRow";
import { deleteStoredPhotos, storePhoto } from "./photos";
import { zouzaPhotoUrls } from "./photoRules";
import { refusalMessage } from "./writeErrors";
import { t } from "../i18n/native";
import { publishBlockerFromError } from "../listings/details";
import { isMissingColumnError } from "../listings/draft";
import { isEdited, type EditablePhoto } from "../listings/photoSort";
import type { ImageKind, Listing, ListingImage } from "../../types";

const BUCKET = "listing-images";
/** The slot /api/photos/upload uses for a floor plan, after every photo. */
const PLAN_INDEX = 99;
const APP_URL = (process.env.EXPO_PUBLIC_APP_URL || "https://www.zouza.ai").replace(/\/$/, "");

/** False only when the website's photo check says no; if it can't run, the photo passes. */
async function photoAllowed(url: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(`${APP_URL}/api/photos/screen`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url }),
      signal: controller.signal,
    });
    return !res.ok || ((await res.json()) as { allowed?: boolean }).allowed !== false;
  } catch {
    return true;
  } finally {
    clearTimeout(timer);
  }
}

/** Thrown when a photo can't be stored, so a listing never goes live with pictures missing. */
export class PhotoUploadError extends Error {}

/**
 * Uploads local photo URIs and returns their public URLs: through the Zouza website into Cloudflare R2,
 * or, if that is unavailable, straight into Supabase Storage so a listing can still be published.
 * Photos already shrunk on the phone (see shrinkPhoto) are what arrive here.
 */
export async function uploadListingImages(
  ownerId: string,
  listingId: string,
  localUris: string[]
): Promise<string[]> {
  if (!supabase) return localUris;

  const urls: string[] = [];
  for (let i = 0; i < localUris.length; i++) {
    const stored = await storePhoto(localUris[i], listingId, i);
    if (stored && "refused" in stored) {
      await deleteStoredPhotos({ urls: zouzaPhotoUrls(urls) });
      throw new PhotoUploadError(t("error.photoRefused", { n: i + 1 }));
    }
    if (stored) {
      urls.push(stored.url);
      continue;
    }

    // A name of its own: photos can be added to a home later, and must never replace an earlier one.
    const path = `${ownerId}/${listingId}/${i}-${Date.now().toString(36)}.jpg`;
    const base64 = await FileSystem.readAsStringAsync(localUris[i], { encoding: "base64" });
    const { error } = await supabase.storage.from(BUCKET).upload(path, decode(base64), {
      contentType: "image/jpeg",
      upsert: true,
    });
    if (error) throw new PhotoUploadError(t("error.photoUpload", { n: i + 1 }));
    const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    if (!(await photoAllowed(url))) {
      await supabase.storage.from(BUCKET).remove([path]);
      throw new PhotoUploadError(t("error.photoRefused", { n: i + 1 }));
    }
    urls.push(url);
  }
  return urls;
}

export interface SaveProblem {
  /** What to tell the owner, when they can do something about it. */
  problem: string | null;
  /** The publish check that refused (migration 0016): show `publish.blocked.<blocker>`. */
  blocker?: string;
}

const refused = (error: { message?: string } | null): SaveProblem => ({
  problem: refusalMessage(error, t),
  blocker: publishBlockerFromError(error?.message) ?? undefined,
});

/** Photo rows, with their categories and cover if the database has those columns. */
async function insertImages(rows: ImageInsert[]) {
  const first = await supabase!.from("listing_images").insert(rows).select("*");
  if (!first.error || !isMissingColumnError(first.error)) return first;
  return supabase!.from("listing_images").insert(withoutImageDetails(rows)).select("*");
}

export interface Saved {
  /** The database predates migration 0015 and the listing was saved without its details: say so. */
  detailsDropped: boolean;
  /** Asked to publish, kept as it was instead: a rent-to-own whose terms couldn't be stored would be a different offer. */
  heldBack: boolean;
}

/** Inserts a listing, live or as a draft, and its images. */
export async function createListingInSupabase(
  listing: Listing,
  ownerId: string
): Promise<({ id: string } & Saved) | SaveProblem> {
  if (!supabase) return { problem: null };

  const row = toListingInsert(listing, ownerId);
  const saved: Saved = { detailsDropped: false, heldBack: false };
  let listingId: string | null = null;
  let error: { code?: string; message: string } | null = null;
  for (const attempt of writesToTry(row)) {
    saved.detailsDropped = attempt.detailsDropped;
    saved.heldBack = attempt.detailsDropped && !!listing.rent_to_own && row.status === "published";
    const written = await supabase.from("listings").insert(saved.heldBack ? { ...attempt.row, status: "draft" } : attempt.row).select("id").single();
    error = written.error;
    listingId = (written.data?.id as string | undefined) ?? null;
    if (!isMissingColumnError(error)) break;
  }
  if (error || !listingId) return refused(error);

  const images = toImageInserts(listingId, listing.images);
  if (images.length > 0) {
    const { error: imagesError } = await insertImages(images);
    if (imagesError) {
      await supabase.from("listings").delete().eq("id", listingId);
      return refused(imagesError);
    }
  }

  return { id: listingId, ...saved };
}

const offline = () => t("error.offline");

function writeProblem(error: { message: string } | null) {
  if (!error) return null;
  return refusalMessage(error, t) ?? offline();
}

export async function setListingStatus(id: string, status: "published" | "archived"): Promise<string | null> {
  if (!supabase) return offline();
  const { error } = await supabase.from("listings").update({ status }).eq("id", id);
  return writeProblem(error);
}

/** Saves an edited listing. */
export async function updateListing(id: string, columns: ListingUpdate): Promise<Saved | SaveProblem> {
  if (!supabase) return { problem: offline() };
  const saved: Saved = { detailsDropped: false, heldBack: false };
  let error: { code?: string; message: string } | null = null;
  for (const attempt of writesToTry(columns)) {
    saved.detailsDropped = attempt.detailsDropped;
    saved.heldBack = attempt.detailsDropped && !!columns.rent_to_own && columns.status === "published";
    const row = { ...attempt.row };
    if (saved.heldBack) delete row.status;
    ({ error } = await supabase.from("listings").update(row).eq("id", id));
    if (!isMissingColumnError(error)) break;
  }
  if (!error) return saved;
  const why = refused(error);
  return { blocker: why.blocker, problem: why.problem ?? (why.blocker ? null : offline()) };
}

/**
 * Stores the gallery as the owner left it: removed photos, order, cover and labels, in one call
 * (arrange_listing_images, migration 0015; owners can't change those columns themselves).
 * "order-only": a database without that function, where the cover was put in front instead.
 * "unsupported": such a database, and the order couldn't be stored either.
 */
export async function savePhotos(listingId: string, before: ListingImage[], photos: EditablePhoto[]): Promise<"saved" | "order-only" | "unsupported" | "failed"> {
  if (!supabase) return "failed";
  const asStored = [...before].sort((a, b) => a.position - b.position);
  const look = (p: { id: string; category?: string | null; category_source?: string | null }, cover?: boolean) => [p.id, p.category ?? "", p.category_source ?? "", !!cover].join();
  if (asStored.map((img) => look(img, img.is_cover)).join("|") === photos.map((p) => look(p, p.cover)).join("|")) return "saved";
  const kept = new Set(photos.map((p) => p.id));
  const gone = before.filter((img) => !kept.has(img.id));
  if (gone.length > 0) {
    // AI versions before their originals: an edited image may not exist without its source.
    for (const batch of [gone.filter(isEdited), gone.filter((img) => !isEdited(img))]) {
      if (batch.length === 0) continue;
      const { error } = await supabase.from("listing_images").delete().in("id", batch.map((img) => img.id));
      if (error) return "failed";
    }
    void removeStoredFiles(gone.map((img) => img.uri));
  }

  if (photos.length === 0) return "saved";
  const cover = photos.find((p) => p.cover);
  const { error } = await supabase.rpc("arrange_listing_images", {
    target: listingId,
    ordered: photos.map((p) => p.id),
    cover: cover?.id ?? null,
    labels: photos.map((p) => p.category ?? null),
  });
  if (!error) return "saved";
  if (error.code !== "PGRST202") return "failed";
  const ordered = cover ? [cover, ...photos.filter((p) => p !== cover)] : photos;
  for (const [i, p] of ordered.entries()) {
    const moved = await supabase.from("listing_images").update({ sort_order: i }).eq("id", p.id);
    if (moved.error) return "unsupported";
  }
  return "order-only";
}

/** Uploads photos to a home that already exists and returns them as saved. Throws PhotoUploadError. */
export async function addPhotos(ownerId: string, listingId: string, localUris: string[], existing: EditablePhoto[]): Promise<EditablePhoto[]> {
  const urls = await uploadListingImages(ownerId, listingId, localUris);
  const images: ListingImage[] = urls.map((uri, i) => ({ id: String(i), listing_id: listingId, uri, position: i }));
  const rows = toImageInserts(listingId, images, existing.length);
  const { data, error } = await insertImages(rows);
  if (error || !data) {
    void removeStoredFiles(urls);
    throw new PhotoUploadError(refusalMessage(error, t) ?? offline());
  }
  return (data as { id: string; url: string }[]).map((row) => ({ id: row.id, uri: row.url }));
}

/** The floor plan can be changed: a new picture to store, or null to take it off. */
export type PlanSaved = "saved" | "upload" | "failed" | "unsupported";

/**
 * Stores a floor plan image and shows it as it is. A 3D view belongs to one image, so a new image
 * (or none) clears it, and it has to be made and approved again on the website.
 */
export async function saveFloorPlan(listingId: string, localUri: string | null, previousUrl: string | null): Promise<PlanSaved> {
  if (!supabase) return "failed";
  let url: string | null = null;
  if (localUri) {
    const stored = await storePhoto(localUri, listingId, PLAN_INDEX);
    if (!stored || "refused" in stored) return "upload";
    url = stored.url;
  }
  const { error } = await supabase.from("listings").update({ floor_plan_url: url, floor_plan_model: null, floor_plan_model_status: "none" }).eq("id", listingId);
  if (error) {
    if (url) void deleteStoredPhotos({ urls: [url] });
    return isMissingColumnError(error) ? "unsupported" : "failed";
  }
  if (previousUrl) void deleteStoredPhotos({ urls: zouzaPhotoUrls([previousUrl]) });
  return "saved";
}

export type CheckKind = "identity" | "ownership" | "authorization";
/** listing id → the state of each check that was started. */
export type VerificationStates = Record<string, Partial<Record<CheckKind, string>>>;

/** Where each home's checks stand, for its owner. null: the database doesn't have them yet (migration 0019). */
export async function fetchVerification(listingIds: string[]): Promise<VerificationStates | null> {
  if (!supabase || listingIds.length === 0) return {};
  const { data, error } = await supabase.from("verification_checks").select("listing_id, kind, status").in("listing_id", listingIds);
  if (error?.code === "PGRST205" || error?.code === "42P01") return null;
  if (error) throw new Error(error.message);
  const states: VerificationStates = {};
  for (const row of data as { listing_id: string; kind: CheckKind; status: string }[]) (states[row.listing_id] ??= {})[row.kind] = row.status;
  return states;
}

/** Publishes an AI version of a photo next to its original. It is labelled wherever it is shown. */
export async function publishStagedPhoto(
  listingId: string,
  original: EditablePhoto,
  staged: { url: string; kind: Exclude<ImageKind, "photo">; prompt: string },
  position: number,
): Promise<{ photo: EditablePhoto } | { problem: string }> {
  if (!supabase) return { problem: offline() };
  // No retry without the new columns here: that would store an AI image as an ordinary photo.
  const { data, error } = await supabase
    .from("listing_images")
    .insert({
      listing_id: listingId,
      url: staged.url,
      sort_order: position,
      kind: staged.kind,
      source_image_id: original.id,
      edit_prompt: staged.prompt,
      category: original.category ?? null,
      category_source: original.category_source ?? null,
    })
    .select("id")
    .single();
  if (error || !data) return { problem: refusalMessage(error, t) ?? offline() };
  return {
    photo: { id: data.id as string, uri: staged.url, kind: staged.kind, source_image_id: original.id, category: original.category, category_source: original.category_source, cover: false },
  };
}

/** Best effort: files nothing points at any more. */
async function removeStoredFiles(urls: string[]) {
  await deleteStoredPhotos({ urls: zouzaPhotoUrls(urls) });
  const paths = bucketPaths(urls);
  if (paths.length > 0) await supabase?.storage.from(BUCKET).remove(paths);
}

const bucketPaths = (urls: string[]) =>
  urls
    .map((url) => url.split(`/${BUCKET}/`)[1])
    .filter((path): path is string => !!path)
    .map((path) => decodeURIComponent(path));

/** Photos first: once the row is gone nothing points at them. */
export async function deleteListing(listing: Listing): Promise<string | null> {
  if (!supabase) return offline();
  const files = [...listing.images.map((img) => img.uri), ...(listing.floor_plan_url ? [listing.floor_plan_url] : [])];
  if (!(await deleteStoredPhotos({ urls: zouzaPhotoUrls(files) }))) {
    return t("error.photosNotDeleted");
  }
  const paths = bucketPaths(listing.images.map((img) => img.uri));
  if (paths.length > 0) {
    const { error } = await supabase.storage.from(BUCKET).remove(paths);
    if (error) return t("error.photosNotDeleted");
  }
  const { error } = await supabase.from("listings").delete().eq("id", listing.id);
  return writeProblem(error);
}

/** Fetches all published listings from Supabase (for Search and Home). */
export async function fetchPublishedListings(): Promise<Listing[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("listings")
    .select("*, listing_images(*)")
    .eq("status", "published")
    .order("created_at", { ascending: false });
  if (error || !data) return [];
  return (data as unknown as ListingRow[]).map(fromListingRow);
}

/** Homes by id, as far as the signed-in person may see them. */
export async function fetchListingsByIds(ids: string[]): Promise<Listing[]> {
  if (!supabase || ids.length === 0) return [];
  const { data, error } = await supabase.from("listings").select("*, listing_images(*)").in("id", ids);
  if (error || !data) return [];
  return (data as unknown as ListingRow[]).map(fromListingRow);
}

/** Fetches listings owned by the given user (for the owner dashboard). */
export async function fetchMyListings(ownerId: string): Promise<Listing[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("listings")
    .select("*, listing_images(*)")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false });
  if (error || !data) return [];
  return (data as unknown as ListingRow[]).map(fromListingRow);
}
