import {
    Camera,
    LineLayer,
    type LineLayerStyle,
    MapView,
    MarkerView,
    ShapeSource,
} from "@rnmapbox/maps";
import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { useBatterySaver } from "@/hooks/use-battery-saver";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { getBounds } from "@/utils/bounds";

import { MapboxTerrain } from "./mapbox-terrain";
import { PhotoPinMarker, ROUTE_MAP_PADDING } from "./photo-pin-marker";
import { RouteEndMarker, RouteStartMarker } from "./route-end-marker";
import { useMapMode } from "../hooks/use-map-mode";
import { useMapThreeD } from "../hooks/use-map-three-d";
import { getRouteLayers, ROUTE_SOURCE_ID } from "../style/map-styles";
import { toMapboxLayer } from "../style/mapbox-layers";
import {
    ensureMapboxToken,
    getMapboxProfile,
    getMapboxStyleURL,
    hasTerrain,
} from "../style/mapbox-style";
import type { TrailRouteMapProps } from "../types";

/** Whether the Mapbox token is there: the sheet then shows its map. */
function mapboxReady(): boolean {
    try {
        ensureMapboxToken();
        return true;
    } catch {
        return false;
    }
}

/**
 * Map of a route, on Mapbox, framed on the whole line, with photo pins
 * along it. It zooms in and pans, but never zooms out past that framing,
 * nor pans the route out of sight. No rotation or tilt. The web keeps
 * `maplibre-gl` (`trail-route-map.web.tsx`).
 */
export function TrailRouteMap({
    route,
    color,
    pins = [],
    onPressPin,
}: TrailRouteMapProps) {
    const colors = useThemeColors();
    const profile = getMapboxProfile(useBatterySaver());
    const chosenMode = useMapMode();
    const mode = profile.baseMap ?? chosenMode;
    const threeD = useMapThreeD();
    const mapRef = useRef<MapView>(null);
    // Zoom of the initial framing, once the map has laid it out.
    const [fitZoom, setFitZoom] = useState<number | undefined>(undefined);

    if (!mapboxReady()) {
        return (
            <View
                style={[
                    styles.container,
                    styles.placeholder,
                    { backgroundColor: colors.placeholder },
                ]}
            >
                <Text
                    style={[
                        styles.error,
                        { color: colors["foreground-muted"] },
                    ]}
                >
                    Carte indisponible
                </Text>
            </View>
        );
    }

    const [west, south, east, north] = getBounds([
        ...route,
        ...pins.map((pin) => pin.lngLat),
    ]);
    const bounds = { ne: [east, north], sw: [west, south] };

    return (
        <View style={styles.container}>
            <MapView
                ref={mapRef}
                style={styles.map}
                styleURL={getMapboxStyleURL(mode)}
                scaleBarEnabled={false}
                compassEnabled={false}
                rotateEnabled={false}
                pitchEnabled={false}
                preferredFramesPerSecond={profile.framesPerSecond}
                // Mapbox's logo and attribution must stay visible.
                logoPosition={{ bottom: 8, left: 8 }}
                attributionPosition={{ bottom: 8, left: 96 }}
                onDidFinishLoadingMap={() => {
                    void mapRef.current
                        ?.getZoom()
                        .then(setFitZoom)
                        .catch(() => undefined);
                }}
            >
                <Camera
                    defaultSettings={{
                        bounds,
                        padding: {
                            paddingTop: ROUTE_MAP_PADDING.top,
                            paddingRight: ROUTE_MAP_PADDING.right,
                            paddingBottom: ROUTE_MAP_PADDING.bottom,
                            paddingLeft: ROUTE_MAP_PADDING.left,
                        },
                    }}
                    minZoomLevel={fitZoom}
                    maxBounds={bounds}
                />
                {hasTerrain(threeD, false, profile) && (
                    <MapboxTerrain profile={profile} />
                )}
                <ShapeSource
                    id={ROUTE_SOURCE_ID}
                    shape={{
                        type: "Feature",
                        properties: {},
                        geometry: { type: "LineString", coordinates: route },
                    }}
                >
                    {getRouteLayers(mode, color).map((spec) => {
                        const layer = toMapboxLayer(spec);
                        return (
                            <LineLayer
                                key={layer.id}
                                id={layer.id}
                                filter={layer.filter}
                                style={layer.style as LineLayerStyle}
                            />
                        );
                    })}
                </ShapeSource>
                {/* Route ends last, so they stay above the pins. */}
                {pins.map((pin) => (
                    <MarkerView
                        key={pin.id}
                        coordinate={pin.lngLat}
                        anchor={{ x: 0.5, y: 1 }}
                        allowOverlap
                    >
                        <PhotoPinMarker
                            photoUrl={pin.photoUrl}
                            label={pin.label}
                            onPress={
                                onPressPin
                                    ? () => onPressPin(pin.id)
                                    : undefined
                            }
                        />
                    </MarkerView>
                ))}
                <MarkerView coordinate={route[0]} allowOverlap>
                    <RouteStartMarker color={color} />
                </MarkerView>
                <MarkerView coordinate={route[route.length - 1]} allowOverlap>
                    <RouteEndMarker color={color} />
                </MarkerView>
            </MapView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    map: { flex: 1 },
    placeholder: {
        alignItems: "center",
        justifyContent: "center",
    },
    error: { fontSize: 14 },
});
