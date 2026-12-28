// The arithmetic behind the full-screen photo viewer. Pure; marked as worklets because the
// gestures call it on the UI thread.

export const MAX_ZOOM = 4;
export const DOUBLE_TAP_ZOOM = 2.5;

export interface Placement {
  scale: number;
  x: number;
  y: number;
}

export interface Stage {
  width: number;
  height: number;
}

/** Keeps a zoomed photo from being dragged off the screen; at normal size it sits in the middle. */
export function clampPlacement(p: Placement, stage: Stage): Placement {
  "worklet";
  const scale = Math.min(MAX_ZOOM, Math.max(1, p.scale));
  const maxX = ((scale - 1) * stage.width) / 2;
  const maxY = ((scale - 1) * stage.height) / 2;
  return { scale, x: Math.min(maxX, Math.max(-maxX, p.x)), y: Math.min(maxY, Math.max(-maxY, p.y)) };
}

/** Zooms so that the point under the fingers stays under the fingers. */
export function zoomAround(from: Placement, scale: number, point: { x: number; y: number }, stage: Stage): Placement {
  "worklet";
  const next = Math.min(MAX_ZOOM, Math.max(1, scale));
  const px = point.x - stage.width / 2;
  const py = point.y - stage.height / 2;
  const ratio = next / from.scale;
  return clampPlacement({ scale: next, x: px - (px - from.x) * ratio, y: py - (py - from.y) * ratio }, stage);
}

/** Where a swipe ends up: the next photo after a fifth of the screen or a flick, else back again. */
export function pageAfterSwipe(page: number, dx: number, velocity: number, width: number, count: number): number {
  "worklet";
  const step = Math.abs(dx) > width / 5 || Math.abs(velocity) > 600 ? (dx < 0 || (dx === 0 && velocity < 0) ? 1 : -1) : 0;
  return Math.min(count - 1, Math.max(0, page + step));
}
