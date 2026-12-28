// What Zouza's server does with listing photos beyond storing them: naming the room, so the gallery
// can be ordered, and AI staging. Both need a signed-in person and their permission to send photos.
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { ensurePhotoConsent } from "../ai/consent";
import { labelsFrom, type EditablePhoto } from "../listings/photoSort";
import type { PhotoCategory } from "../listings/details";
import type { ImageKind } from "../../types";
import { classifiableUrl, MAX_THUMBNAIL_CHARS, thumbnailSize } from "./photoRules";
import { authHeader } from "./photos";

const APP_URL = (process.env.EXPO_PUBLIC_APP_URL || "https://www.zouza.ai").replace(/\/$/, "");

/** A small JPEG as a data: URL. Enough to tell a kitchen from a bedroom. */
async function thumbnail(uri: string): Promise<string | null> {
  try {
    const image = await ImageManipulator.manipulate(uri).resize(thumbnailSize).renderAsync();
    const { base64 } = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.6, base64: true });
    const url = base64 ? `data:image/jpeg;base64,${base64}` : null;
    return url && url.length <= MAX_THUMBNAIL_CHARS ? url : null;
  } catch {
    return null;
  }
}

/**
 * What each photo shows. An empty map when Zouza can't look (signed out, offline, not allowed, no
 * model): the photos then simply stay in the order they were added. `requested` is for a tap on
 * "Sort with Zouza", which may ask for permission again.
 */
export async function classifyPhotos(photos: EditablePhoto[], requested = false): Promise<Map<string, PhotoCategory | null>> {
  const none = new Map<string, PhotoCategory | null>();
  if (photos.length === 0) return none;
  const auth = await authHeader();
  if (!auth.authorization || !(await ensurePhotoConsent(requested))) return none;
  const ids: string[] = [];
  const images: string[] = [];
  for (const p of photos.slice(0, 40)) {
    const image = classifiableUrl(p.uri) ? p.uri : await thumbnail(p.uri);
    if (!image) continue;
    ids.push(p.id);
    images.push(image);
  }
  if (images.length === 0) return none;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000);
  try {
    const res = await fetch(`${APP_URL}/api/photos/classify`, {
      method: "POST",
      headers: { "content-type": "application/json", ...auth },
      body: JSON.stringify({ images }),
      signal: controller.signal,
    });
    if (!res.ok) return none;
    return labelsFrom(ids, ((await res.json()) as { categories?: unknown }).categories);
  } catch {
    return none;
  } finally {
    clearTimeout(timer);
  }
}

export type StageProblem = "plan_required" | "limit" | "unavailable" | "failed" | "no_consent";

/** An AI version of one saved photo. Nobody sees it until the owner publishes it. */
export async function stagePhoto(input: {
  listingId: string;
  imageId: string;
  prompt: string;
  mode: Exclude<ImageKind, "photo">;
}): Promise<{ url: string } | { problem: StageProblem }> {
  if (!(await ensurePhotoConsent(true))) return { problem: "no_consent" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 150_000);
  try {
    const res = await fetch(`${APP_URL}/api/photos/stage`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(await authHeader()) },
      body: JSON.stringify({ listing_id: input.listingId, image_id: input.imageId, prompt: input.prompt, mode: input.mode }),
      signal: controller.signal,
    });
    if (res.ok) {
      const { url } = (await res.json()) as { url?: string };
      return url ? { url } : { problem: "failed" };
    }
    if (res.status === 403) return { problem: "plan_required" };
    if (res.status === 429) return { problem: "limit" };
    return { problem: res.status === 503 || res.status === 404 ? "unavailable" : "failed" };
  } catch {
    return { problem: "failed" };
  } finally {
    clearTimeout(timer);
  }
}
