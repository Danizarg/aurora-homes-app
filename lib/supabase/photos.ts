// Listing photos in the app: shrink on the phone, store through the Zouza website (which holds the
// Cloudflare R2 keys; the app never does), delete through the same door.
import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { supabase } from "./client";
import { resizeFor } from "./photoRules";

const APP_URL = (process.env.EXPO_PUBLIC_APP_URL || "https://www.zouza.ai").replace(/\/$/, "");

/** A photo no bigger than a listing needs (long edge 1600 px, JPEG): about 0.3 MB instead of 2-8 MB. */
export async function shrinkPhoto(uri: string, width?: number, height?: number): Promise<string> {
  const size = resizeFor(width, height);
  try {
    // Always re-encoded, even when small: a camera original may be HEIC, which the website won't take.
    const context = ImageManipulator.manipulate(uri);
    if (size) context.resize(size);
    const image = await context.renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.72 });
    return saved.uri;
  } catch (e) {
    console.warn("[photos] couldn't shrink", e);
    return uri; // the original still uploads
  }
}

/** The session token for zouza.ai, or nothing when signed out. */
export async function authHeader(): Promise<Record<string, string>> {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token;
  return token ? { authorization: `Bearer ${token}` } : {};
}

export type Stored = { url: string } | { refused: true } | null;

/** One photo into our storage. null means it is unavailable (use Supabase Storage); refused means the content check said no. */
export async function storePhoto(uri: string, listingId: string, index: number): Promise<Stored> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000);
  try {
    const form = new FormData();
    form.append("photo", new File(uri) as unknown as Blob);
    form.append("listing", listingId);
    form.append("index", String(index));
    const res = await fetch(`${APP_URL}/api/photos/upload`, {
      method: "POST",
      headers: await authHeader(),
      body: form,
      signal: controller.signal,
    });
    if (res.status === 422) return { refused: true };
    if (!res.ok) {
      console.warn("[photos] upload answered", res.status);
      return null;
    }
    const { url } = (await res.json()) as { url?: string };
    return url ? { url } : null;
  } catch (e) {
    console.warn("[photos] upload failed", e);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Removes photos from our storage: the given addresses, or everything this person has stored. False if it couldn't. */
export async function deleteStoredPhotos(what: { urls: string[] } | { all: true }): Promise<boolean> {
  if ("urls" in what && what.urls.length === 0) return true;
  try {
    const res = await fetch(`${APP_URL}/api/photos/delete`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(await authHeader()) },
      body: JSON.stringify(what),
      signal: AbortSignal.timeout(60_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
