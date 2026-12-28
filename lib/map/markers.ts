/** What the discovery map draws, worked out without any map component so node can test it. */

/** Marker sizes in points. The pointer's tip is the bottom edge, and the bottom edge is the coordinate. */
export const PIN = { pill: 30, pointer: 8 } as const;
export const PIN_SELECTED = { pill: 36, pointer: 10 } as const;

export type PinKind = "price" | "selected" | "cluster";

export const pinHeight = (kind: PinKind) => {
  const size = kind === "price" ? PIN : PIN_SELECTED;
  // The pointer tucks 1pt under the label so no gap can show between them.
  return size.pill + size.pointer - 1;
};

/**
 * Both ways a map library can be told "the bottom centre is the place": Google Maps reads
 * `anchor`, Apple Maps only knows an offset of the marker's middle, in points.
 */
export const pinAnchor = (kind: PinKind) => ({ anchor: { x: 0.5, y: 1 }, centerOffset: { x: 0, y: -pinHeight(kind) / 2 } });

export interface PinPoint {
  id: string;
  lat: number;
  lng: number;
  price: string;
}

export interface ClusterPoint {
  clusterId: number;
  lat: number;
  lng: number;
  count: number;
  /** Zooming in can never pull these homes apart: they share a building or an address. */
  stuck: boolean;
  ids: string[];
}

export type MapMarker =
  | (PinPoint & { type: "home"; key: string; selected: boolean; zIndex: number; /** Set when it stands for one of several homes at the same spot. */ group?: { clusterId: number; index: number; count: number } })
  | { type: "cluster"; key: string; clusterId: number; lat: number; lng: number; count: number; stuck: boolean; zIndex: number };

export const SELECTED_Z = 10_000;

/**
 * Markers in drawing order. The further north, the higher it is drawn: a label stands above
 * its own point, so this way a neighbour can cover part of a label but never a pointer's tip.
 * The selected home is on top of everything, even when it would be hidden in a cluster.
 */
export function buildMarkers(points: PinPoint[], clusters: ClusterPoint[], selected: PinPoint | null): MapMarker[] {
  const lats = [...new Set([...points, ...clusters].map((p) => p.lat))].sort((a, b) => a - b);
  const rank = new Map(lats.map((lat, i) => [lat, i + 1]));
  const out: MapMarker[] = [];
  for (const c of clusters) {
    out.push({ type: "cluster", key: `c-${c.clusterId}`, clusterId: c.clusterId, lat: c.lat, lng: c.lng, count: c.count, stuck: c.stuck, zIndex: rank.get(c.lat)! });
  }
  for (const p of points) {
    if (p.id === selected?.id) continue;
    out.push({ ...p, type: "home", key: p.id, selected: false, zIndex: rank.get(p.lat)! });
  }
  if (selected) {
    const home = clusters.find((c) => c.stuck && c.ids.includes(selected.id));
    out.push({
      ...selected,
      type: "home",
      // A new key makes the map draw it afresh; it keeps a picture of markers it already has.
      key: `${selected.id}-selected`,
      selected: true,
      zIndex: SELECTED_Z,
      group: home ? { clusterId: home.clusterId, index: home.ids.indexOf(selected.id), count: home.ids.length } : undefined,
    });
  }
  return out;
}

/** Tapping homes that share one spot goes through them one by one, and round again. */
export function nextInGroup(ids: string[], selectedId: string | null): string | undefined {
  return ids[(selectedId === null ? 0 : ids.indexOf(selectedId) + 1) % ids.length];
}
