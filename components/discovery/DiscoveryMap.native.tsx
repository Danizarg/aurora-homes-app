import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import MapView, { Marker, type Region as MapRegion } from "react-native-maps";
import { boundsFromRegion, regionFromBounds, type Region } from "../../lib/geo/bounds";
import { useT } from "../../lib/i18n/native";
import { useFormat } from "../../lib/i18n/useFormat";
import { registerMapController } from "../../lib/map/controller";
import { pinAnchor, type MapMarker } from "../../lib/map/markers";
import { useDiscovery } from "../../lib/store/discovery";
import { haptic } from "../../lib/ui/haptics";
import { MapPin } from "../map/MapPin";
import { useMapMarkers } from "./useMapMarkers";
import type { Listing } from "../../types";
import type { GeoBounds, GeoPoint } from "../../types/search";

const SPAIN: Region = { latitude: 40.0, longitude: -3.7, latitudeDelta: 9, longitudeDelta: 9 };

interface DiscoveryMapProps {
  listings: Listing[];
  /** Listings shown in list mode but not pinned (no own coordinates). */
  onUnpinnedCount?: (n: number) => void;
}

/**
 * The main map. Every published listing with real coordinates is a price
 * label whose pointer stands on the spot; dense areas collapse into count
 * clusters that split as you zoom (see useMapMarkers). Panning updates the search viewport (debounced upstream),
 * the camera is remembered, and Zouza drives it through the map controller.
 */
export function DiscoveryMap({ listings, onUnpinnedCount }: DiscoveryMapProps) {
  const t = useT();
  const format = useFormat();
  const mapRef = useRef<MapView>(null);
  const camera = useDiscovery((s) => s.camera);
  const target = useDiscovery((s) => s.criteria.target);
  const userLocation = useDiscovery((s) => s.userLocation);
  const selectedId = useDiscovery((s) => s.selectedListingId);
  const select = useDiscovery((s) => s.select);
  const setCamera = useDiscovery((s) => s.setCamera);
  const setCriteria = useDiscovery((s) => s.setCriteria);

  const [region, setRegion] = useState<Region>(() =>
    camera ?? (target ? regionFromBounds(target.bounds) : userLocation ? { latitude: userLocation.lat, longitude: userLocation.lng, latitudeDelta: 0.25, longitudeDelta: 0.25 } : SPAIN)
  );
  const regionRef = useRef(region);
  useEffect(() => {
    regionRef.current = region;
  }, [region]);
  const programmatic = useRef(false);

  const { points, markers, openCluster } = useMapMarkers(listings, region, selectedId);
  useEffect(() => onUnpinnedCount?.(listings.length - points.length), [listings.length, points.length, onUnpinnedCount]);

  const animateTo = useCallback((r: Region, duration = 900) => {
    programmatic.current = true;
    mapRef.current?.animateToRegion(r as MapRegion, duration);
    setTimeout(() => (programmatic.current = false), duration + 150);
  }, []);

  useEffect(() => {
    registerMapController({
      flyToBounds: (b: GeoBounds, duration) => animateTo(regionFromBounds(b), duration),
      flyToPoint: (p: GeoPoint, halfKm = 3, duration) =>
        animateTo({ latitude: p.lat, longitude: p.lng, latitudeDelta: (halfKm * 2) / 111, longitudeDelta: (halfKm * 2) / (111 * Math.max(0.2, Math.cos((p.lat * Math.PI) / 180))) }, duration),
      zoomBy: (factor) => {
        const r = regionRef.current;
        animateTo({ ...r, latitudeDelta: r.latitudeDelta * factor, longitudeDelta: r.longitudeDelta * factor }, 500);
      },
      focusListing: (id) => {
        const p = points.find((x) => x.id === id);
        if (!p) return;
        const r = regionRef.current;
        const latDelta = Math.min(r.latitudeDelta, 0.03);
        // Shift the centre down a little so the pin stays clear of the preview card.
        animateTo({ latitude: p.lat - latDelta * 0.22, longitude: p.lng, latitudeDelta: latDelta, longitudeDelta: Math.min(r.longitudeDelta, 0.03) }, 600);
      },
    });
    return () => registerMapController(null);
  }, [animateTo, points]);

  function onRegionChangeComplete(r: MapRegion) {
    const next: Region = { latitude: r.latitude, longitude: r.longitude, latitudeDelta: r.latitudeDelta, longitudeDelta: r.longitudeDelta };
    setRegion(next);
    setCamera(next);
    // Viewport becomes the search area whether the user panned or Zouza flew here.
    setCriteria({ bounds: boundsFromRegion(next) });
  }

  function onPressPin(id: string) {
    haptic.light();
    select(id);
    const p = points.find((x) => x.id === id);
    if (!p) return;
    const r = regionRef.current;
    animateTo({ ...r, latitude: p.lat - r.latitudeDelta * 0.18, longitude: p.lng }, 450);
  }

  function onPressCluster(clusterId: number, lat: number, lng: number) {
    const target = openCluster(clusterId);
    if (target?.type === "select") return onPressPin(target.id);
    if (!target) return;
    haptic.select();
    const span = 360 / Math.pow(2, target.zoom);
    animateTo({ latitude: lat, longitude: lng, latitudeDelta: span * 0.6, longitudeDelta: span }, 600);
  }

  function onPressMarker(m: MapMarker) {
    if (m.type === "cluster") onPressCluster(m.clusterId, m.lat, m.lng);
    else if (m.group) onPressCluster(m.group.clusterId, m.lat, m.lng);
    else onPressPin(m.id);
  }

  return (
    <MapView
      ref={mapRef}
      style={StyleSheet.absoluteFill}
      initialRegion={region as MapRegion}
      onRegionChangeComplete={onRegionChangeComplete}
      onPress={() => select(null)}
      showsUserLocation={!!userLocation}
      showsMyLocationButton={false}
      showsCompass={false}
      toolbarEnabled={false}
      rotateEnabled={false}
      pitchEnabled={false}
      mapPadding={{ top: 120, right: 0, bottom: 180, left: 0 }}
    >
      {markers.map((m) => {
        const kind = m.type === "cluster" ? "cluster" : m.selected ? "selected" : "price";
        const label = m.type === "cluster" ? format.number(m.count) : m.group ? `${m.price} · ${format.number(m.group.index + 1)}/${format.number(m.group.count)}` : m.price;
        return (
          <Marker
            // The label is part of the key: the map keeps a picture of a marker it has drawn once.
            key={`${m.key}-${label}`}
            coordinate={{ latitude: m.lat, longitude: m.lng }}
            {...pinAnchor(kind)}
            zIndex={m.zIndex}
            tracksViewChanges={false}
            accessibilityLabel={m.type === "cluster" ? t(m.stuck ? "map.cluster.sameSpot" : "map.cluster", { n: format.number(m.count) }) : t("map.homeAt", { price: m.price })}
            onPress={(e) => {
              // Otherwise the map takes the same tap and closes what it has just opened.
              e.stopPropagation();
              onPressMarker(m);
            }}
          >
            <MapPin kind={kind} label={label} />
          </Marker>
        );
      })}
    </MapView>
  );
}
