// Real Supabase-backed reads/writes for listings, used once
// EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY are configured
// (see lib/supabase/client.ts). Falls back to no-ops when not configured —
// callers should check `isSupabaseConfigured` first.
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";
import { supabase } from "./client";
import { fromListingRow, toImageInserts, toListingInsert, type ListingRow } from "./listingRow";
import type { Listing } from "../../types";

const BUCKET = "listing-images";

/** Uploads local photo URIs to Supabase Storage and returns their public URLs. */
export async function uploadListingImages(
  ownerId: string,
  listingId: string,
  localUris: string[]
): Promise<string[]> {
  if (!supabase) return localUris;

  const urls: string[] = [];
  for (let i = 0; i < localUris.length; i++) {
    const uri = localUris[i];
    const path = `${ownerId}/${listingId}/${i}.jpg`;
    try {
      const base64 = await FileSystem.readAsStringAsync(uri, { encoding: "base64" });
      const { error } = await supabase.storage.from(BUCKET).upload(path, decode(base64), {
        contentType: "image/jpeg",
        upsert: true,
      });
      if (error) {
        urls.push(uri);
        continue;
      }
      const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
      urls.push(data.publicUrl);
    } catch {
      urls.push(uri);
    }
  }
  return urls;
}

/** Inserts a listing (and its images) into Supabase. */
export async function createListingInSupabase(listing: Listing, ownerId: string): Promise<string | null> {
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("listings")
    .insert(toListingInsert(listing, ownerId))
    .select("id")
    .single();

  if (error || !data) return null;

  const listingId = data.id as string;

  const images = toImageInserts(listingId, listing.images);
  if (images.length > 0) await supabase.from("listing_images").insert(images);

  return listingId;
}

/** Fetches all published listings from Supabase (for Search/Home alongside the mock catalog). */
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
