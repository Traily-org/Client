import {
    Camera,
    LineLayer,
    type LineLayerStyle,
    MapView,
    MarkerView,
    ShapeSource,
} from "@rnmapbox/maps";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";

import { useBatterySaver } from "@/hooks/use-battery-saver";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { type Bounds, getBounds } from "@/utils/bounds";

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
 * How far past the route's box the camera may go, as a share of its longer
 * side: room for the framing's padding, whether Mapbox bounds the camera's
 * center or the whole view.
 */
const MAX_BOUNDS_MARGIN = 0.75;

/**
 * Where the camera may go: the route's box with the same margin on every
 * side, so that a straight route (north to south, say) can still be panned
 * beside, and framed with its padding.
 */
function cameraBounds([west, south, east, north]: Bounds): Bounds {
    // A degree of longitude shrinks with the latitude.
    const shrink = Math.cos((((south + north) / 2) * Math.PI) / 180);
    const margin =
        Math.max((east - west) * shrink, north - south) * MAX_BOUNDS_MARGIN;
    const sideways = margin / shrink;
    return [west - sideways, south - margin, east + sideways, north + margin];
}

const NO_SAFE_AREA = { top: 0, bottom: 0 };

/**
 * Map of a route, on Mapbox, framed on the whole line, with photo pins
 * along it. Interactive, it zooms in and pans, but never zooms out past
 * that framing, nor pans the route out of sight; otherwise it is a still
 * view. No rotation or tilt. The web keeps `maplibre-gl`
 * (`trail-route-map.web.tsx`).
 */
export function TrailRouteMap({
    route,
    color,
    pins = [],
    onPressPin,
    interactive = true,
    safeArea = NO_SAFE_AREA,
}: TrailRouteMapProps) {
    const colors = useThemeColors();
    const profile = getMapboxProfile(useBatterySaver());
    const chosenMode = useMapMode();
    const mode = profile.baseMap ?? chosenMode;
    const threeD = useMapThreeD();
    const cameraRef = useRef<Camera>(null);
    // Zoom of the framing, read once the map stands still on it: the
    // widest view allowed.
    const [fitZoom, setFitZoom] = useState<number | undefined>(undefined);
    const framingRef = useRef(false);
    // Zoom the framing moved the camera to, before the map stands still.
    const framedZoomRef = useRef<number | undefined>(undefined);
    const [frameRequest, setFrameRequest] = useState(0);
    const loadedRef = useRef(false);
    const sizeRef = useRef({ width: 0, height: 0 });

    const box = getBounds([...route, ...pins.map((pin) => pin.lngLat)]);
    const [west, south, east, north] = box;
    const bounds = { ne: [east, north], sw: [west, south] };
    const [maxWest, maxSouth, maxEast, maxNorth] = cameraBounds(box);
    const padding = {
        paddingTop: ROUTE_MAP_PADDING.top + safeArea.top,
        paddingRight: ROUTE_MAP_PADDING.right,
        paddingBottom: ROUTE_MAP_PADDING.bottom + safeArea.bottom,
        paddingLeft: ROUTE_MAP_PADDING.left,
    };

    // After the render that lifted the old widest view: still on the
    // camera, it would hold it at the old zoom.
    const moveToFraming = useEffectEvent(() => {
        cameraRef.current?.setCamera({
            bounds,
            padding,
            animationDuration: 0,
        });
    });
    useEffect(() => {
        if (frameRequest > 0) moveToFraming();
    }, [frameRequest]);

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

    // iOS counts the logo's margins from the safe area, Android from the
    // screen's edge.
    const logoBottom = 8 + (Platform.OS === "android" ? safeArea.bottom : 0);

    // Fits the whole route at the map's actual size: on load, and again
    // whenever that size changes (a sheet still opening, a rotation).
    function frame() {
        framingRef.current = true;
        framedZoomRef.current = undefined;
        setFitZoom(undefined);
        setFrameRequest((count) => count + 1);
    }

    /** The framing's zoom becomes the widest view allowed. */
    function endFraming(zoom: number | undefined) {
        framingRef.current = false;
        setFitZoom(zoom);
    }

    return (
        <View
            style={styles.container}
            onLayout={(event) => {
                const { width, height } = event.nativeEvent.layout;
                const size = sizeRef.current;
                if (width === size.width && height === size.height) return;
                sizeRef.current = { width, height };
                if (loadedRef.current) frame();
            }}
        >
            <MapView
                style={styles.map}
                styleURL={getMapboxStyleURL(mode)}
                scaleBarEnabled={false}
                compassEnabled={false}
                rotateEnabled={false}
                pitchEnabled={false}
                scrollEnabled={interactive}
                zoomEnabled={interactive}
                preferredFramesPerSecond={profile.framesPerSecond}
                // Mapbox's logo and attribution must stay visible.
                logoPosition={{ bottom: logoBottom, left: 8 }}
                attributionPosition={{ bottom: logoBottom, left: 96 }}
                onDidFinishLoadingMap={() => {
                    loadedRef.current = true;
                    frame();
                }}
                onCameraChanged={(state) => {
                    if (!framingRef.current) return;
                    // A finger moved the map before it stood still: the
                    // framing's zoom, not the finger's, is the widest view.
                    if (state.gestures.isGestureActive) {
                        endFraming(framedZoomRef.current);
                    } else {
                        framedZoomRef.current = state.properties.zoom;
                    }
                }}
                onMapIdle={(state) => {
                    if (framingRef.current) endFraming(state.properties.zoom);
                }}
            >
                <Camera
                    ref={cameraRef}
                    defaultSettings={{ bounds, padding }}
                    minZoomLevel={fitZoom}
                    maxBounds={{
                        ne: [maxEast, maxNorth],
                        sw: [maxWest, maxSouth],
                    }}
                />
                {hasTerrain(threeD, profile) && <MapboxTerrain />}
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
                                interactive && onPressPin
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
