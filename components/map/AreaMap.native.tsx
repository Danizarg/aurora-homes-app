import { StyleSheet, View } from "react-native";
import MapView, { Circle, Marker } from "react-native-maps";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../../constants/theme";
import { useT } from "../../lib/i18n/native";
import type { AreaMapProps } from "./AreaMap";
import { placeIcon } from "./placeIcons";
import { placeName } from "./placeText";

/**
 * Native listing map (Apple Maps on iOS, Google Maps on Android): a tinted
 * circle over the area instead of an exact pin, and tappable pins for the
 * nearby places the user is reading about.
 */
export function AreaMap({ center, radiusMeters, places, selectedId, onPressPlace, onPressMap }: AreaMapProps) {
  const t = useT();
  return (
    <MapView
      style={StyleSheet.absoluteFill}
      initialRegion={{ latitude: center.lat, longitude: center.lng, latitudeDelta: 0.025, longitudeDelta: 0.025 }}
      showsPointsOfInterests
      showsCompass={false}
      toolbarEnabled={false}
      onPress={onPressMap}
    >
      <Circle center={{ latitude: center.lat, longitude: center.lng }} radius={radiusMeters} fillColor={colors.mapArea} strokeColor={colors.mapAreaLine} strokeWidth={2} />
      {places.map((p) => {
        const selected = p.id === selectedId;
        return (
          <Marker
            // A new key when selected: the map keeps a picture of a marker it has drawn once.
            key={selected ? `${p.id}-selected` : p.id}
            coordinate={{ latitude: p.point.lat, longitude: p.point.lng }}
            anchor={{ x: 0.5, y: 0.5 }}
            zIndex={selected ? 10 : 1}
            tracksViewChanges={false}
            accessibilityLabel={placeName(t, p)}
            onPress={(e) => {
              e.stopPropagation();
              onPressPlace(p);
            }}
          >
            {/* The empty margin is part of the marker, so a fingertip finds the small pin. */}
            <View style={styles.touch}>
              <View style={[styles.pin, selected && styles.pinSelected]}>
                <Ionicons name={placeIcon[p.category]} size={selected ? 18 : 14} color={selected ? colors.white : colors.primaryDark} />
              </View>
            </View>
          </Marker>
        );
      })}
    </MapView>
  );
}

const styles = StyleSheet.create({
  touch: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  pin: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.white, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: colors.primary },
  pinSelected: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.primary, borderColor: colors.white, borderWidth: 2 },
});
