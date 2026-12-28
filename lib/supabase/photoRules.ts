// Plain rules about listing photos, kept free of native modules so they can be tested in Node.

/** The long edge of a stored photo, in pixels: sharp on any phone, about a tenth of a camera original. */
export const MAX_PHOTO_EDGE = 1600;

/** What to ask the resizer for: the long edge down to MAX_PHOTO_EDGE, or null when it is already small enough. */
export function resizeFor(width: number | undefined, height: number | undefined): { width: number } | { height: number } | null {
  if (!width || !height) return { width: MAX_PHOTO_EDGE }; // unknown size: let the resizer cap the width
  if (Math.max(width, height) <= MAX_PHOTO_EDGE) return null;
  return width >= height ? { width: MAX_PHOTO_EDGE } : { height: MAX_PHOTO_EDGE };
}

/** True for a photo kept in Zouza's own storage (www.zouza.ai/photos/...). Older ones sit in Supabase Storage. */
export const isZouzaPhoto = (url: string) => /^https?:\/\/[^/]+\/photos\//.test(url);

/** The stored addresses among `urls` that our server can delete. */
export const zouzaPhotoUrls = (urls: string[]) => urls.filter(isZouzaPhoto);

/** Small enough to send 40 at once, large enough to recognise a room. */
export const thumbnailSize = { width: 320 };
/** The longest data: URL /api/photos/classify takes. */
export const MAX_THUMBNAIL_CHARS = 400_000;

/** Stored photos the classifier will fetch by address (the hosts it allows); anything else is sent as a thumbnail. */
export const classifiableUrl = (url: string) =>
  /^https:\/\/(www\.)?zouza\.ai\/photos\//.test(url) || /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\//.test(url);
