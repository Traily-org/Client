import Mapbox, {
    Atmosphere,
    Camera,
    LineLayer,
    Logger,
    MapView,
    MarkerView,
    RasterDemSource,
    ShapeSource,
    Terrain,
} from "@rnmapbox/maps";
import { type ComponentProps, useRef, useState } from "react";
import {
    PanResponder,
    StyleSheet,
    useWindowDimensions,
    View,
} from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getBounds } from "@/utils/bounds";

import {
    type CameraPadding,
    FOLLOW_FOCUS_FROM_BOTTOM,
    FOLLOW_ZOOM,
} from "./hike-camera";
import { HikePositionMarker } from "./hike-position-marker";
import { PhotoPinMarker } from "./photo-pin-marker";
import { useHikeCamera } from "../hooks/use-hike-camera";
import { toHikeGeoJSON } from "../services/hike-geojson";
import {
    getMapboxRouteLine,
    MAPBOX_ATMOSPHERE,
    MAPBOX_DEFAULT_ROUTE_COLOR,
    MAPBOX_DEM_MAX_ZOOM,
    MAPBOX_DEM_TILE_SIZE,
    MAPBOX_DEM_URL,
    MAPBOX_FOLLOW_PITCH,
    MAPBOX_ROUTE_CASING,
    MAPBOX_STYLE_URL,
    MAPBOX_TERRAIN_EXAGGERATION,
    MAPBOX_TOKEN,
    MAPBOX_TRACK_CASING,
    MAPBOX_TRACK_LINE,
    MAPBOX_WALKED_LINE,
} from "../style/mapbox-hike-style";
import type { MapHike, PhotoPin } from "../types";

if (MAPBOX_TOKEN) void Mapbox.setAccessToken(MAPBOX_TOKEN);

// POC diagnostics: Mapbox logs every failed tile, flooding the console.
// Show each distinct message once.
const loggedMessages = new Set<string>();
Logger.setLogCallback(({ message }) => {
    if (loggedMessages.has(message)) return true;
    loggedMessages.add(message);
    return false;
});

/** What `onMapLoadingError` receives (the package doesn't export it). */
type MapLoadingErrorPayload = Parameters<
    NonNullable<ComponentProps<typeof MapView>["onMapLoadingError"]>
>[0];

// Which source and tile fail, once per source and error kind.
const loadingErrors = new Map<string, number>();
function reportLoadingError(payload?: MapLoadingErrorPayload) {
    if (!__DEV__ || !payload) return;
    const key = `${payload.type ?? "?"} ${payload.sourceId ?? "?"}`;
    const count = (loadingErrors.get(key) ?? 0) + 1;
    loadingErrors.set(key, count);
    if (count === 1 || count % 100 === 0) {
        console.warn(
            `[mapbox] ${key} failed ×${count} (tile ${payload.tileId ?? "-"}): ${payload.error}`,
        );
    }
}

/** Points a finger moves before a drag goes to the rail, not a tap. */
const RAIL_DRAG_SLOP = 8;

const WALKED = ["==", ["get", "kind"], "walked"] as const;
const TRACK = ["==", ["get", "kind"], "track"] as const;

interface MapboxHikeMapProps {
    hike: MapHike;
    /** Color of the picked trail (its difficulty). */
    routeColor?: string;
    bottomOffset: number;
    pins: PhotoPin[];
    onPressPin?: (pinId: string) => void;
    onStopFollowing?: () => void;
    onLeaveRail?: () => void;
}

function toMapboxPadding({ top, right, bottom, left }: CameraPadding) {
    return {
        paddingTop: top,
        paddingRight: right,
        paddingBottom: bottom,
        paddingLeft: left,
    };
}

/**
 * POC: the hike view on Mapbox, laid over the MapLibre map while a hike
 * runs, for its 3D terrain and sky. Same camera as the MapLibre hike view
 * (`useHikeCamera`), tilted further; while the hike runs, dragging the map
 * slides the camera along the route (the rail). Native only, the web keeps
 * MapLibre.
 */
export function MapboxHikeMap({
    hike,
    routeColor = MAPBOX_DEFAULT_ROUTE_COLOR,
    bottomOffset,
    pins,
    onPressPin,
    onStopFollowing,
    onLeaveRail,
}: MapboxHikeMapProps) {
    const insets = useSafeAreaInsets();
    const { width, height } = useWindowDimensions();
    const cameraRef = useRef<Camera>(null);
    const mapRef = useRef<MapView>(null);
    // Read by the walker's arrow, without a render.
    const mapBearing = useSharedValue(0);
    // Whether a finger moved the camera since the map last stood still.
    const gestureRef = useRef(false);

    const hikeCamera = useHikeCamera({
        hike,
        bottomOffset,
        onStopFollowing,
        onLeaveRail,
        // The ground under the walker's spot on screen.
        focusCoordinate: async () => {
            try {
                const point = await mapRef.current?.getCoordinateFromView([
                    width / 2,
                    height * (1 - FOLLOW_FOCUS_FROM_BOTTOM),
                ]);
                return point ? [point[0], point[1]] : null;
            } catch {
                return null;
            }
        },
        maxPitch: MAPBOX_FOLLOW_PITCH,
        relief: {
            exaggeration: MAPBOX_TERRAIN_EXAGGERATION,
            elevationAt: async (lngLat) => {
                try {
                    return (
                        (await mapRef.current?.queryTerrainElevation(lngLat)) ??
                        null
                    );
                } catch {
                    // Terrain not loaded there yet.
                    return null;
                }
            },
        },
        controls: {
            follow: (stop) =>
                cameraRef.current?.setCamera({
                    centerCoordinate: stop.center,
                    zoomLevel: stop.zoom,
                    heading: stop.bearing,
                    pitch: stop.pitch,
                    padding: toMapboxPadding(stop.padding),
                    animationDuration: stop.duration,
                    animationMode:
                        stop.duration === 0
                            ? "none"
                            : stop.easing === "linear"
                              ? "linearTo"
                              : "easeTo",
                }),
            frame: (route, padding, duration) => {
                const [west, south, east, north] = getBounds(route);
                cameraRef.current?.setCamera({
                    bounds: { ne: [east, north], sw: [west, south] },
                    padding: toMapboxPadding(padding),
                    heading: 0,
                    pitch: 0,
                    animationDuration: duration,
                    animationMode: "easeTo",
                });
            },
        },
    });

    // One-finger drags move the camera on the route's magnetic rail while
    // the hike runs: up and down along it, sideways off it against its
    // magnet. Pinches stay with the map. Created once: the rail reads refs.
    const [railDrag] = useState(() => {
        const { rail } = hikeCamera;
        let last = { dx: 0, dy: 0 };
        return PanResponder.create({
            onMoveShouldSetPanResponderCapture: (_, gesture) =>
                gesture.numberActiveTouches === 1 &&
                Math.hypot(gesture.dx, gesture.dy) > RAIL_DRAG_SLOP &&
                rail.start(),
            onPanResponderGrant: () => {
                last = { dx: 0, dy: 0 };
            },
            onPanResponderMove: (_, gesture) => {
                // A second finger: a pinch for the map, not a slide.
                if (gesture.numberActiveTouches === 1) {
                    rail.move(gesture.dx - last.dx, gesture.dy - last.dy);
                }
                last = { dx: gesture.dx, dy: gesture.dy };
            },
            onPanResponderRelease: (_, gesture) => rail.end(gesture.vy),
            onPanResponderTerminate: () => rail.end(0),
            onPanResponderTerminationRequest: () => false,
        });
    });

    const ornamentBottom = insets.bottom + bottomOffset + 8;
    // The rail moves the camera while the hike runs: no free panning,
    // turning or tilting meanwhile.
    const freeMap = !hikeCamera.railEnabled;
    // On the rail, a pinch zooms about the camera's focus (the walker's
    // spot, at 70 % of the height) without moving the map, so the camera
    // stays on the route.
    const railGestures = {
        focalPoint: {
            x: width / 2,
            y: height * (1 - FOLLOW_FOCUS_FROM_BOTTOM),
        },
        pinchPanEnabled: false,
    };

    return (
        <View style={StyleSheet.absoluteFill} {...railDrag.panHandlers}>
            <MapView
                ref={mapRef}
                style={StyleSheet.absoluteFill}
                styleURL={MAPBOX_STYLE_URL}
                scaleBarEnabled={false}
                compassEnabled={false}
                scrollEnabled={freeMap}
                rotateEnabled={freeMap}
                pitchEnabled={freeMap}
                gestureSettings={freeMap ? undefined : railGestures}
                // Mapbox's logo and attribution must stay visible.
                logoPosition={{ bottom: ornamentBottom, left: 8 }}
                attributionPosition={{ bottom: ornamentBottom, left: 96 }}
                onCameraChanged={(state) => {
                    mapBearing.set(state.properties.heading);
                    hikeCamera.handleCamera(state.properties);
                    if (state.gestures.isGestureActive && !gestureRef.current) {
                        gestureRef.current = true;
                        hikeCamera.handleMoveStart(true);
                    }
                }}
                onMapLoadingError={reportLoadingError}
                onMapIdle={(state) => {
                    hikeCamera.handleMoveEnd(
                        state.properties.zoom,
                        gestureRef.current,
                    );
                    gestureRef.current = false;
                }}
            >
                <Camera
                    ref={cameraRef}
                    defaultSettings={{
                        centerCoordinate: hike.position.lngLat,
                        zoomLevel: FOLLOW_ZOOM,
                        heading: hike.position.heading,
                        pitch: MAPBOX_FOLLOW_PITCH,
                    }}
                    minZoomLevel={hikeCamera.zoomRange.min}
                    maxZoomLevel={hikeCamera.zoomRange.max}
                />
                <RasterDemSource
                    id="traily-dem"
                    url={MAPBOX_DEM_URL}
                    tileSize={MAPBOX_DEM_TILE_SIZE}
                    maxZoomLevel={MAPBOX_DEM_MAX_ZOOM}
                >
                    <Atmosphere style={MAPBOX_ATMOSPHERE} />
                    <Terrain
                        style={{ exaggeration: MAPBOX_TERRAIN_EXAGGERATION }}
                    />
                </RasterDemSource>
                <ShapeSource
                    id="traily-route"
                    shape={{
                        type: "Feature",
                        properties: {},
                        geometry: {
                            type: "LineString",
                            coordinates: hike.route,
                        },
                    }}
                >
                    <LineLayer
                        id="traily-route-casing"
                        style={MAPBOX_ROUTE_CASING}
                    />
                    <LineLayer
                        id="traily-route-line"
                        style={getMapboxRouteLine(routeColor)}
                    />
                </ShapeSource>
                <ShapeSource
                    id="traily-hike"
                    shape={toHikeGeoJSON(hike.walkedRoute, hike.track)}
                >
                    <LineLayer
                        id="traily-hike-walked"
                        filter={WALKED}
                        style={MAPBOX_WALKED_LINE}
                    />
                    <LineLayer
                        id="traily-hike-track-casing"
                        filter={TRACK}
                        style={MAPBOX_TRACK_CASING}
                    />
                    <LineLayer
                        id="traily-hike-track"
                        filter={TRACK}
                        style={MAPBOX_TRACK_LINE}
                    />
                </ShapeSource>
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
                {/* The walker, above everything else. */}
                <MarkerView coordinate={hike.position.lngLat} allowOverlap>
                    <HikePositionMarker
                        heading={hike.position.heading}
                        mapBearing={mapBearing}
                    />
                </MarkerView>
            </MapView>
        </View>
    );
}
