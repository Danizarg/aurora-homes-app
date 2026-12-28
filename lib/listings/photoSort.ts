// Gallery rules for the owner's photo grid: labels from Zouza, the order, and which photo leads.
// Pure (Node-testable). The order itself is orderPhotos() in ./details.ts, shared with the website.
import { asPhotoCategory, orderPhotos, suggestCover, type PhotoCategory } from "./details.ts";
import type { ImageKind } from "../../types/index.ts";

export interface EditablePhoto {
  /** The database id for a saved photo, the local address for one picked just now. */
  id: string;
  uri: string;
  /** undefined: not looked at yet. null: looked at, nothing recognised. */
  category?: PhotoCategory | null;
  category_source?: "ai" | "owner" | null;
  cover?: boolean;
  kind?: ImageKind;
  source_image_id?: string | null;
}

export const isEdited = (p: { kind?: string | null }) => p.kind === "virtually_staged" || p.kind === "ai_redesigned";

/** AI versions don't take a photo slot, here or in the database. */
export const realPhotoCount = (photos: { kind?: string | null }[]) => photos.filter((p) => !isEdited(p)).length;

/** Exactly one cover, always a real photo: the one chosen, or Zouza's suggestion when there is none. */
export function withCover<T extends EditablePhoto>(photos: T[]): T[] {
  if (photos.length === 0) return photos;
  const chosen = photos.findIndex((p) => p.cover && !isEdited(p));
  const real = photos.filter((p) => !isEdited(p));
  const suggested = real.length > 0 ? photos.indexOf(real[suggestCover(real)]) : 0;
  const at = chosen >= 0 ? chosen : suggested;
  return photos.map((p, i) => (Boolean(p.cover) === (i === at) ? p : { ...p, cover: i === at }));
}

/**
 * Puts Zouza's labels on the photos that are still there (the owner may have removed or added some
 * meanwhile) and sorts the gallery. An order or cover the owner chose is left alone.
 */
export function applyLabels<T extends EditablePhoto>(
  photos: T[],
  labels: Map<string, PhotoCategory | null>,
  owner: { ordered: boolean; pickedCover: boolean },
): T[] {
  const labelled = photos.map((p) =>
    labels.has(p.id) && p.category_source !== "owner"
      ? { ...p, category: labels.get(p.id) ?? null, category_source: labels.get(p.id) ? ("ai" as const) : null }
      : p,
  );
  const ordered = owner.ordered ? labelled : orderPhotos(labelled);
  return withCover(owner.pickedCover ? ordered : ordered.map((p) => (p.cover ? { ...p, cover: false } : p)));
}

export function movePhoto<T>(photos: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= photos.length || to < 0 || to >= photos.length) return photos;
  const next = [...photos];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export const makeCover = <T extends EditablePhoto>(photos: T[], id: string): T[] =>
  withCover(photos.map((p) => ({ ...p, cover: p.id === id })));

/** Removes a photo together with the AI versions made from it: they can't be shown without their original. */
export function removePhoto<T extends EditablePhoto>(photos: T[], id: string): T[] {
  return withCover(photos.filter((p) => p.id !== id && p.source_image_id !== id));
}

/** The cell of a grid the finger is over, from a drag that began in cell `from`. */
export function dropIndex(from: number, dx: number, dy: number, cell: { width: number; height: number }, columns: number, count: number): number {
  "worklet"; // called on the UI thread while dragging
  const column = Math.min(columns - 1, Math.max(0, (from % columns) + Math.round(dx / cell.width)));
  const row = Math.max(0, Math.floor(from / columns) + Math.round(dy / cell.height));
  return Math.min(count - 1, row * columns + column);
}

/** The server's answer as labels per photo. A list of the wrong length is no answer at all. */
export function labelsFrom(ids: string[], categories: unknown): Map<string, PhotoCategory | null> {
  if (!Array.isArray(categories) || categories.length !== ids.length) return new Map();
  return new Map(ids.map((id, i) => [id, asPhotoCategory(categories[i])]));
}
