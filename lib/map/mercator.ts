/** Web-mercator pixels, for the tile map the web build draws itself. Pure. */
import type { GeoPoint } from "../geo/nearby.ts";

export const TILE = 256;
export const MIN_ZOOM = 3;
export const MAX_ZOOM = 18;

export interface Pixel {
  x: number;
  y: number;
}

const MAX_LAT = 85.0511;

/** Position on the whole-world map at this zoom, in pixels from its north-west corner. */
export function toPixel(p: GeoPoint, zoom: number): Pixel {
  const size = TILE * 2 ** zoom;
  const lat = (Math.max(-MAX_LAT, Math.min(MAX_LAT, p.lat)) * Math.PI) / 180;
  return { x: ((p.lng + 180) / 360) * size, y: ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * size };
}

export function fromPixel(px: Pixel, zoom: number): GeoPoint {
  const size = TILE * 2 ** zoom;
  return { lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * px.y) / size))) * 180) / Math.PI, lng: (px.x / size) * 360 - 180 };
}

/** How many pixels a distance on the ground covers at this place and zoom. */
export function metresToPixels(metres: number, lat: number, zoom: number): number {
  return (metres * TILE * 2 ** zoom) / (40_075_016 * Math.cos((lat * Math.PI) / 180));
}

/** The closest whole zoom at which this much longitude still fits in `width` pixels. */
export function zoomForSpan(longitudeDelta: number, width: number): number {
  const zoom = Math.floor(Math.log2((360 * Math.max(1, width)) / (TILE * Math.max(longitudeDelta, 0.0001))));
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
}

/** The tiles that cover a view, with where each goes. Columns wrap round the world. */
export function tilesFor(center: GeoPoint, zoom: number, width: number, height: number): { key: string; x: number; y: number; left: number; top: number }[] {
  const c = toPixel(center, zoom);
  const left = c.x - width / 2;
  const top = c.y - height / 2;
  const count = 2 ** zoom;
  const out = [];
  for (let ty = Math.max(0, Math.floor(top / TILE)); ty * TILE < top + height && ty < count; ty++) {
    for (let tx = Math.floor(left / TILE); tx * TILE < left + width; tx++) {
      out.push({ key: `${zoom}/${tx}/${ty}`, x: ((tx % count) + count) % count, y: ty, left: tx * TILE - left, top: ty * TILE - top });
    }
  }
  return out;
}
