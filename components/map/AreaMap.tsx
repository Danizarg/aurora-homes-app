import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../../constants/theme";
import type { GeoPoint } from "../../lib/geo/distance";
import type { NearbyPlace } from "../../lib/geo/places";
import { useT } from "../../lib/i18n/native";
import { placeIcon } from "./placeIcons";
import { placeName } from "./placeText";
import { TileMap, type TileView } from "./TileMap";

export interface AreaMapProps {
  center: GeoPoint;
  /** Radius of the area circle in metres. */
  radiusMeters: number;
  places: NearbyPlace[];
  selectedId: string | null;
  onPressPlace: (place: NearbyPlace) => void;
  onPressMap?: () => void;
  /** The small map inside the listing page; on the web it leaves scrolling to the page. */
  inline?: boolean;
}

/** Web build of the listing's map; the native one is AreaMap.native.tsx. Fills its parent. */
export function AreaMap({ center, radiusMeters, places, selectedId, onPressPlace, onPressMap, inline }: AreaMapProps) {
  const t = useT();
  const [view, setView] = useState<TileView>({ center, zoom: 14 });
  return (
    <TileMap
      view={view}
      onChange={setView}
      area={{ center, radiusMeters }}
      onPressMap={onPressMap}
      fixed={inline}
      markers={places.map((p) => {
        const selected = p.id === selectedId;
        return {
          key: p.id,
          point: p.point,
          zIndex: selected ? 10 : 1,
          anchor: "middle",
          label: placeName(t, p),
          onPress: () => onPressPlace(p),
          node: (
            <View style={[styles.pin, selected && styles.pinSelected]}>
              <Ionicons name={placeIcon[p.category]} size={selected ? 18 : 14} color={selected ? colors.white : colors.primaryDark} />
            </View>
          ),
        };
      })}
    />
  );
}

const styles = StyleSheet.create({
  pin: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.white, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: colors.primary },
  pinSelected: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.primary, borderColor: colors.white, borderWidth: 2 },
});
