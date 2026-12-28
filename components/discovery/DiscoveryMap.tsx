import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { boundsFromRegion, regionFromBounds, type Region } from "../../lib/geo/bounds";
import { useT } from "../../lib/i18n/native";
import { useFormat } from "../../lib/i18n/useFormat";
import { registerMapController } from "../../lib/map/controller";
import { fromPixel, MAX_ZOOM, toPixel, zoomForSpan } from "../../lib/map/mercator";
import type { MapMarker } from "../../lib/map/markers";
import { useDiscovery } from "../../lib/store/discovery";
import type { Listing } from "../../types";
import { MapPin } from "../map/MapPin";
import { TileMap, type TileView } from "../map/TileMap";
import { useMapMarkers } from "./useMapMarkers";

const SPAIN: TileView = { center: { lat: 40, lng: -3.7 }, zoom: 6 };

interface DiscoveryMapProps {
  listings: Listing[];
  onUnpinnedCount?: (n: number) => void;
}

function regionOf(view: TileView, size: { width: number; height: number }): Region {
  const c = toPixel(view.center, view.zoom);
  const nw = fromPixel({ x: c.x - size.width / 2, y: c.y - size.height / 2 }, view.zoom);
  const se = fromPixel({ x: c.x + size.width / 2, y: c.y + size.height / 2 }, view.zoom);
  return { latitude: view.center.lat, longitude: view.center.lng, latitudeDelta: nw.lat - se.lat, longitudeDelta: se.lng - nw.lng };
}

/**
 * Web build of the main map: the same markers, clusters and controller as the native one
 * (DiscoveryMap.native.tsx), on tiles drawn by TileMap.
 */
export function DiscoveryMap({ listings, onUnpinnedCount }: DiscoveryMapProps) {
  const t = useT();
  const format = useFormat();
  const camera = useDiscovery((s) => s.camera);
  const target = useDiscovery((s) => s.criteria.target);
  const selectedId = useDiscovery((s) => s.selectedListingId);
  const select = useDiscovery((s) => s.select);
  const setCamera = useDiscovery((s) => s.setCamera);
  const setCriteria = useDiscovery((s) => s.setCriteria);

  const [size, setSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<TileView>(() => {
    const start = camera ?? (target ? regionFromBounds(target.bounds) : null);
    return start ? { center: { lat: start.latitude, lng: start.longitude }, zoom: zoomForSpan(start.longitudeDelta, 800) } : SPAIN;
  });
  const region = useMemo(() => regionOf(view, { width: Math.max(size.width, 1), height: Math.max(size.height, 1) }), [view, size]);
  const { points, markers, openCluster } = useMapMarkers(listings, region, selectedId);
  useEffect(() => onUnpinnedCount?.(listings.length - points.length), [listings.length, points.length, onUnpinnedCount]);

  // The view is the search area, whoever moved it.
  useEffect(() => {
    if (size.width === 0) return;
    setCamera(region);
    setCriteria({ bounds: boundsFromRegion(region) });
  }, [region, size.width, setCamera, setCriteria]);

  const latest = useRef({ size, points });
  useEffect(() => {
    latest.current = { size, points };
  });
  useEffect(() => {
    const width = () => latest.current.size.width || 800;
    registerMapController({
      flyToBounds: (b) => {
        const r = regionFromBounds(b);
        setView({ center: { lat: r.latitude, lng: r.longitude }, zoom: zoomForSpan(r.longitudeDelta, width()) });
      },
      flyToPoint: (p, halfKm = 3) => setView({ center: p, zoom: zoomForSpan((halfKm * 2) / (111 * Math.max(0.2, Math.cos((p.lat * Math.PI) / 180))), width()) }),
      zoomBy: (factor) => setView((v) => ({ ...v, zoom: Math.max(3, Math.min(MAX_ZOOM, v.zoom + (factor < 1 ? 1 : -1))) })),
      focusListing: (id) => {
        const p = latest.current.points.find((x) => x.id === id);
        if (p) setView((v) => ({ center: { lat: p.lat, lng: p.lng }, zoom: Math.max(v.zoom, 14) }));
      },
    });
    return () => registerMapController(null);
  }, []);

  const press = useCallback(
    (m: MapMarker) => {
      const clusterId = m.type === "cluster" ? m.clusterId : m.group?.clusterId;
      if (clusterId === undefined) return select((m as { id: string }).id);
      const next = openCluster(clusterId);
      if (next?.type === "select") select(next.id);
      else if (next) setView({ center: { lat: m.lat, lng: m.lng }, zoom: Math.min(MAX_ZOOM, next.zoom + 1) });
    },
    [openCluster, select]
  );

  return (
    <TileMap
      view={view}
      onChange={setView}
      onSize={setSize}
      onPressMap={() => select(null)}
      markers={markers.map((m) => ({
        key: m.key,
        point: { lat: m.lat, lng: m.lng },
        zIndex: m.zIndex,
        anchor: "bottom",
        label: m.type === "cluster" ? t(m.stuck ? "map.cluster.sameSpot" : "map.cluster", { n: format.number(m.count) }) : t("map.homeAt", { price: m.price }),
        onPress: () => press(m),
        node: (
          <MapPin
            kind={m.type === "cluster" ? "cluster" : m.selected ? "selected" : "price"}
            label={m.type === "cluster" ? format.number(m.count) : m.group ? `${m.price} · ${format.number(m.group.index + 1)}/${format.number(m.group.count)}` : m.price}
          />
        ),
      }))}
    />
  );
}
