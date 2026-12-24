// Real Supabase-backed reads/writes for listings, used once
// EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY are configured
// (see lib/supabase/client.ts). Falls back to no-ops when not configured —
// callers should check `isSupabaseConfigured` first.
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";
import { supabase } from "./client";
import { fromListingRow, toImageInserts, toListingInsert, type ListingRow } from "./listingRow";
import { deleteStoredPhotos, storePhoto } from "./photos";
import { zouzaPhotoUrls } from "./photoRules";
import { refusalMessage } from "./writeErrors";
import type { Listing } from "../../types";

const BUCKET = "listing-images";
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
      throw new PhotoUploadError(`Photo ${i + 1} isn't allowed on Zouza. Please go back and remove it.`);
    }
    if (stored) {
      urls.push(stored.url);
      continue;
    }

    const path = `${ownerId}/${listingId}/${i}.jpg`;
    const base64 = await FileSystem.readAsStringAsync(localUris[i], { encoding: "base64" });
    const { error } = await supabase.storage.from(BUCKET).upload(path, decode(base64), {
      contentType: "image/jpeg",
      upsert: true,
    });
    if (error) throw new PhotoUploadError(`Photo ${i + 1} didn't upload. Check your connection and try again.`);
    const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    if (!(await photoAllowed(url))) {
      await supabase.storage.from(BUCKET).remove([path]);
      throw new PhotoUploadError(`Photo ${i + 1} isn't allowed on Zouza. Please go back and remove it.`);
    }
    urls.push(url);
  }
  return urls;
}

/**
 * Inserts a listing (and its images) into Supabase. When it isn't saved, `problem` says why
 * if the person can do something about it, and is null otherwise.
 */
export async function createListingInSupabase(
  listing: Listing,
  ownerId: string
): Promise<{ id: string } | { problem: string | null }> {
  if (!supabase) return { problem: null };

  const { data, error } = await supabase
    .from("listings")
    .insert(toListingInsert(listing, ownerId))
    .select("id")
    .single();

  if (error || !data) return { problem: refusalMessage(error) };

  const listingId = data.id as string;

  const images = toImageInserts(listingId, listing.images);
  if (images.length > 0) {
    const { error: imagesError } = await supabase.from("listing_images").insert(images);
    if (imagesError) {
      await supabase.from("listings").delete().eq("id", listingId);
      return { problem: refusalMessage(imagesError) };
    }
  }

  return { id: listingId };
}

const OFFLINE = "That didn't save. Check your connection and try again.";

function writeProblem(error: { message: string } | null) {
  if (!error) return null;
  return refusalMessage(error) ?? OFFLINE;
}

export async function setListingStatus(id: string, status: "published" | "archived"): Promise<string | null> {
  if (!supabase) return OFFLINE;
  const { error } = await supabase.from("listings").update({ status }).eq("id", id);
  return writeProblem(error);
}

export interface ListingEdit {
  title: string;
  description: string;
  price: number | null;
  sale: boolean;
  deposit: number | null;
  utilities: number | null;
}

export async function updateListing(id: string, edit: ListingEdit): Promise<string | null> {
  if (!supabase) return OFFLINE;
  const money = edit.sale
    ? { price_sale: edit.price }
    : {
        price_monthly: edit.price,
        deposit: edit.deposit,
        utilities_monthly: edit.utilities,
        total_move_in_cost: edit.price === null ? null : edit.price + (edit.deposit ?? 0) + (edit.utilities ?? 0),
      };
  const { error } = await supabase
    .from("listings")
    .update({ title: edit.title, description: edit.description, ...money })
    .eq("id", id);
  return writeProblem(error);
}

/** Photos first: once the row is gone nothing points at them. */
export async function deleteListing(listing: Listing): Promise<string | null> {
  if (!supabase) return OFFLINE;
  if (!(await deleteStoredPhotos({ urls: zouzaPhotoUrls(listing.images.map((img) => img.uri)) }))) {
    return "Couldn't delete the photos, so the listing was kept. Try again.";
  }
  const paths = listing.images
    .map((img) => img.uri.split(`/${BUCKET}/`)[1])
    .filter((path): path is string => !!path)
    .map((path) => decodeURIComponent(path));
  if (paths.length > 0) {
    const { error } = await supabase.storage.from(BUCKET).remove(paths);
    if (error) return "Couldn't delete the photos, so the listing was kept. Try again.";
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
