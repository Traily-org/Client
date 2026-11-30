import {
    Atmosphere,
    Camera,
    LineLayer,
    type LineLayerStyle,
    MapView,
    MarkerView,
    RasterDemSource,
    ShapeSource,
    Terrain,
} from "@rnmapbox/maps";
import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { useThemeColors } from "@/hooks/use-theme-colors";
import { getBounds } from "@/utils/bounds";

import { PhotoPinMarker, ROUTE_MAP_PADDING } from "./photo-pin-marker";
import { RouteEndMarker, RouteStartMarker } from "./route-end-marker";
import { useMapMode } from "../hooks/use-map-mode";
import { getRouteLayers, ROUTE_SOURCE_ID } from "../style/map-styles";
import { toMapboxLayer } from "../style/mapbox-layers";
import {
    ensureMapboxToken,
    getMapboxStyleURL,
    hasTerrain,
    MAPBOX_ATMOSPHERE,
    MAPBOX_DEM_MAX_ZOOM,
    MAPBOX_DEM_TILE_SIZE,
    MAPBOX_DEM_URL,
    MAPBOX_TERRAIN_EXAGGERATION,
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
    const mode = useMapMode();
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
                {hasTerrain(mode, false) && (
                    <RasterDemSource
                        id="traily-dem"
                        url={MAPBOX_DEM_URL}
                        tileSize={MAPBOX_DEM_TILE_SIZE}
                        maxZoomLevel={MAPBOX_DEM_MAX_ZOOM}
                    >
                        <Atmosphere style={MAPBOX_ATMOSPHERE} />
                        <Terrain
                            style={{
                                exaggeration: MAPBOX_TERRAIN_EXAGGERATION,
                            }}
                        />
                    </RasterDemSource>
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
