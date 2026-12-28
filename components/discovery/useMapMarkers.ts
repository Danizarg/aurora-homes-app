import { useCallback, useMemo } from "react";
import Supercluster from "supercluster";
import { boundsFromRegion, zoomFromRegion, type Region } from "../../lib/geo/bounds";
import { coordsFor } from "../../lib/geo/cities";
import { useFormat } from "../../lib/i18n/useFormat";
import { buildMarkers, nextInGroup, type ClusterPoint, type PinPoint } from "../../lib/map/markers";
import { hasOwnCoordinates } from "../../lib/search/service";
import type { Listing } from "../../types";

/** Past this zoom nothing is grouped any more by the index; homes still together share one spot. */
const MAX_ZOOM = 17;

type PointProps = { point: PinPoint };
type ClusterTarget = { type: "zoom"; zoom: number } | { type: "select"; id: string } | null;

/**
 * Everything the native and the web map draw: price markers, and clusters where labels would
 * cover each other (supercluster), which split as you zoom. Homes at the very same address
 * can't be split; tapping those goes through them one after another.
 */
export function useMapMarkers(listings: Listing[], region: Region, selectedId: string | null) {
  const format = useFormat();
  const points = useMemo<PinPoint[]>(
    () => listings.filter(hasOwnCoordinates).map((l) => ({ id: l.id, ...coordsFor(l), price: format.listingPrice(l) })),
    [listings, format]
  );

  const index = useMemo(() => {
    const sc = new Supercluster<PointProps>({ radius: 60, maxZoom: MAX_ZOOM, minPoints: 2 });
    sc.load(points.map((point) => ({ type: "Feature" as const, properties: { point }, geometry: { type: "Point" as const, coordinates: [point.lng, point.lat] } })));
    return sc;
  }, [points]);

  const idsIn = useCallback((clusterId: number) => index.getLeaves(clusterId, Infinity).map((f) => f.properties.point.id), [index]);

  const markers = useMemo(() => {
    const b = boundsFromRegion(region);
    const padX = (b.east - b.west) * 0.3;
    const padY = (b.north - b.south) * 0.3;
    const homes: PinPoint[] = [];
    const clusters: ClusterPoint[] = [];
    for (const f of index.getClusters([b.west - padX, b.south - padY, b.east + padX, b.north + padY], Math.min(MAX_ZOOM, Math.max(0, zoomFromRegion(region))))) {
      const props = f.properties;
      if ("cluster_id" in props) {
        const stuck = index.getClusterExpansionZoom(props.cluster_id) > MAX_ZOOM;
        const [lng, lat] = f.geometry.coordinates;
        clusters.push({ clusterId: props.cluster_id, lat, lng, count: props.point_count, stuck, ids: stuck ? idsIn(props.cluster_id) : [] });
      } else homes.push((props as PointProps).point);
    }
    return buildMarkers(homes, clusters, points.find((p) => p.id === selectedId) ?? null);
  }, [index, idsIn, points, region, selectedId]);

  /** What a tap on a cluster does: zoom to where it splits, or move on to the next home at that spot. */
  const openCluster = useCallback(
    (clusterId: number): ClusterTarget => {
      const zoom = index.getClusterExpansionZoom(clusterId);
      if (zoom <= MAX_ZOOM) return { type: "zoom", zoom };
      const id = nextInGroup(idsIn(clusterId), selectedId);
      return id ? { type: "select", id } : null;
    },
    [index, idsIn, selectedId]
  );

  return { points, markers, openCluster };
}
