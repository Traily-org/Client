import {
    Camera,
    CircleLayer,
    type CircleLayerStyle,
    LineLayer,
    type LineLayerStyle,
    Logger,
    MapView,
    MarkerView,
    ShapeSource,
    SymbolLayer,
} from "@rnmapbox/maps";
import * as Haptics from "expo-haptics";
import {
    type ComponentProps,
    useEffect,
    useEffectEvent,
    useRef,
    useState,
} from "react";
import {
    PanResponder,
    Platform,
    StyleSheet,
    useWindowDimensions,
    View,
} from "react-native";
import Animated, {
    useAnimatedStyle,
    useSharedValue,
    withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { mapOverlayColors, withAlpha } from "@/constants/theme-colors";
import { useBatterySaver } from "@/hooks/use-battery-saver";
import { getBounds } from "@/utils/bounds";

import { type CameraPadding, FOLLOW_FOCUS_FROM_BOTTOM } from "./hike-camera";
import { HikePositionMarker } from "./hike-position-marker";
import { MapboxTerrain } from "./mapbox-terrain";
import { PhotoPinMarker } from "./photo-pin-marker";
import { RouteEndMarker } from "./route-end-marker";
import {
    getTrailFocusPadding,
    TRAIL_FOCUS_DURATION,
    TRAIL_HIT_RADIUS,
} from "./trail-focus-camera";
import { useHikeCamera } from "../hooks/use-hike-camera";
import { useMapMode } from "../hooks/use-map-mode";
import { useMapThreeD } from "../hooks/use-map-three-d";
import { useOfflineBaseMap } from "../hooks/use-offline-base-map";
import { toHikeGeoJSON } from "../services/hike-geojson";
import type { RailFocusStore } from "../services/rail-focus";
import { getTrailId, toTrailsGeoJSON } from "../services/trails-geojson";
import {
    getHikeLayers,
    getTrailLayers,
    HIKE_SOURCE_ID,
    TRAIL_TOUCH_LAYER_IDS,
    TRAILS_SOURCE_ID,
    type MapMode,
} from "../style/map-styles";
import { getLabelLayerFilters } from "../style/hike-labels";
import { type MapboxLayer, toMapboxLayer } from "../style/mapbox-layers";
import {
    ensureMapboxToken,
    getMapboxProfile,
    getMapboxStyleURL,
    hasTerrain,
    MAPBOX_TERRAIN_EXAGGERATION,
} from "../style/mapbox-style";
import type { MapTrail, PhotoPin, TrailyMapProps } from "../types";

// Shared defaults, so the data stays the same object between renders.
const NO_TRAILS: MapTrail[] = [];
const NO_PINS: PhotoPin[] = [];

/** Where the map opens: Annecy, until it follows the user's position. */
const INITIAL_VIEW = {
    centerCoordinate: [6.1296, 45.8992] as [number, number],
    zoomLevel: 11,
};

type SymbolLayerFilter = ComponentProps<typeof SymbolLayer>["filter"];
/** How long the compass takes to turn the map north up, in ms. */
const NORTH_TURN_DURATION = 400;
const NO_STYLE_CHANGE = {};

/** Points a finger moves before a drag goes to the hike rail, not a tap. */
const RAIL_DRAG_SLOP = 8;
/**
 * A touch on a trail also reaches the map: a map press this soon after a
 * trail press is that same touch, in ms.
 */
const SAME_TOUCH_MS = 400;

// Mapbox logs every failed tile, flooding the console in development: show
// each distinct message once. Failed tiles (no network, out of the offline
// map) aren't errors: `reportLoadingError` warns of them, once per source.
const loggedMessages = new Set<string>();
Logger.setLogCallback(({ message }) => {
    if (message.includes("Failed to load tile")) return true;
    if (loggedMessages.has(message)) return true;
    loggedMessages.add(message);
    return false;
});

/** What `onMapLoadingError` receives (the package doesn't export it). */
type MapLoadingErrorPayload = Parameters<
    NonNullable<ComponentProps<typeof MapView>["onMapLoadingError"]>
>[0];

// Which source fails, once per source and error kind, in development. A
// log, not a warning: without network, past the offline map, tiles fail.
const loadingErrors = new Map<string, number>();
function reportLoadingError(payload?: MapLoadingErrorPayload) {
    if (!__DEV__ || !payload) return;
    const key = `${payload.type ?? "?"} ${payload.sourceId ?? "?"}`;
    const count = (loadingErrors.get(key) ?? 0) + 1;
    loadingErrors.set(key, count);
    if (count === 1 || count % 100 === 0) {
        console.log(
            `[mapbox] ${key} failed ×${count} (tile ${payload.tileId ?? "-"}): ${payload.error}`,
        );
    }
}

function toMapboxPadding({ top, right, bottom, left }: CameraPadding) {
    return {
        paddingTop: top,
        paddingRight: right,
        paddingBottom: bottom,
        paddingLeft: left,
    };
}

function toMapboxBounds(route: [number, number][]) {
    const [west, south, east, north] = getBounds(route);
    return { ne: [east, north], sw: [west, south] };
}

// The map's queries, kept out of the component: the React Compiler can't
// compile a component with a try/catch around conditional code.

/** Ground point under a screen point, null while unknown. */
async function coordinateAt(
    map: MapView | null,
    x: number,
    y: number,
): Promise<[number, number] | null> {
    if (!map) return null;
    try {
        const [lng, lat] = await map.getCoordinateFromView([x, y]);
        return [lng, lat];
    } catch {
        return null;
    }
}

/** Ground height at a point, in meters; null where the terrain isn't loaded. */
async function elevationAt(
    map: MapView | null,
    lngLat: [number, number],
): Promise<number | null> {
    if (!map) return null;
    try {
        return await map.queryTerrainElevation(lngLat);
    } catch {
        return null;
    }
}

/**
 * Trail drawn within `TRAIL_HIT_RADIUS` of a screen point, if any: a finger
 * is wider than a line.
 */
async function trailAt(
    map: MapView | null,
    x: number,
    y: number,
): Promise<string | null> {
    if (!map) return null;
    const r = TRAIL_HIT_RADIUS;
    let found: Awaited<ReturnType<MapView["queryRenderedFeaturesInRect"]>>;
    try {
        found = await map.queryRenderedFeaturesInRect(
            [y - r, x - r, y + r, x + r],
            [],
            TRAIL_TOUCH_LAYER_IDS,
        );
    } catch {
        // The map went away meanwhile.
        return null;
    }
    return found?.features.map(getTrailId).find((id) => id !== null) ?? null;
}

const RAIL_MARK_SIZE = 10;
const RAIL_MARK_FADE_MS = 150;

/**
 * Faint dot on the route where the camera looks while it rides the hike
 * rail. The camera keeps that point on its focus, where the dot stays
 * while the map slides under it: smooth whatever the pace of the camera's
 * moves. It only moves aside when the magnet or the join draw the camera
 * off the route, on the UI thread, without a render.
 */
function RailFocusMark({ store }: { store: RailFocusStore }) {
    const { width, height } = useWindowDimensions();
    const dx = useSharedValue(0);
    const dy = useSharedValue(0);
    const opacity = useSharedValue(0);

    useEffect(
        () =>
            store.subscribe(() => {
                const offset = store.get();
                if (offset) {
                    dx.set(offset.dx);
                    dy.set(offset.dy);
                }
                opacity.set(
                    withTiming(offset ? 1 : 0, {
                        duration: RAIL_MARK_FADE_MS,
                    }),
                );
            }),
        [store, dx, dy, opacity],
    );

    const animatedStyle = useAnimatedStyle(() => ({
        opacity: opacity.get(),
        transform: [{ translateX: dx.get() }, { translateY: dy.get() }],
    }));

    return (
        <Animated.View
            pointerEvents="none"
            style={[
                styles.railMark,
                {
                    left: width / 2 - RAIL_MARK_SIZE / 2,
                    top:
                        height * (1 - FOLLOW_FOCUS_FROM_BOTTOM) -
                        RAIL_MARK_SIZE / 2,
                },
                animatedStyle,
            ]}
        />
    );
}

/**
 * Draws a layer of the shared spec format with Mapbox's components. The
 * source id comes from the layer: `ShapeSource` only hands it to its
 * direct children, not to the layers inside this component.
 */
function MapboxLayerView({ layer }: { layer: MapboxLayer }) {
    const props = {
        id: layer.id,
        sourceID: layer.sourceID,
        filter: layer.filter,
        minZoomLevel: layer.minZoomLevel,
    };
    return layer.type === "line" ? (
        <LineLayer {...props} style={layer.style as LineLayerStyle} />
    ) : (
        <CircleLayer {...props} style={layer.style as CircleLayerStyle} />
    );
}

/**
 * The home map, on Mapbox: the trails around, their focus and preview, and
 * the hike in progress, on a 3D terrain. While a hike runs, the camera
 * follows the walker, and dragging the map moves it on the route's
 * magnetic rail (see `useHikeCamera`). The web keeps `maplibre-gl`
 * (`traily-map.web.tsx`).
 */
export function TrailyMap({
    bottomOffset = 0,
    trails = NO_TRAILS,
    highlightedTrailId,
    focusedTrailId,
    framedTrail,
    pins = NO_PINS,
    onPressTrail,
    onPressPin,
    onPressMap,
    onViewportChange,
    hike,
    onStopFollowing,
    onLeaveRail,
    bearing,
    northRequest = 0,
}: TrailyMapProps) {
    // A missing token goes to the error boundary, like a failed style.
    ensureMapboxToken();
    const insets = useSafeAreaInsets();
    const { width, height } = useWindowDimensions();
    const profile = getMapboxProfile(useBatterySaver());
    const chosenMode = useMapMode();
    // Without network, the base map saved for offline use, if any.
    const offlineMode = useOfflineBaseMap();
    const mode = offlineMode ?? profile.baseMap ?? chosenMode;
    const threeD = useMapThreeD();
    const terrain = hasTerrain(threeD, profile);
    const mapRef = useRef<MapView>(null);
    const cameraRef = useRef<Camera>(null);
    const [mapReady, setMapReady] = useState(false);
    // Base map whose style has finished loading. Its own label layers are
    // only touched then: an `existing` layer missing from the style on show
    // makes @rnmapbox/maps build a layer without a source, and crash.
    const [styledMode, setStyledMode] = useState<MapMode | null>(null);
    // A new base map reloads the style, even one shown before: e.g.
    // satellite, relief, then satellite again before relief has loaded.
    const [shownMode, setShownMode] = useState(mode);
    if (shownMode !== mode) {
        setShownMode(mode);
        setStyledMode(null);
    }
    // Read by the walker's arrow on every frame, without a render.
    const mapBearing = useSharedValue(0);
    // Whether a finger moved the camera since the map last stood still.
    const gestureRef = useRef(false);
    // When a trail was last pressed, to tell the map's press of that touch.
    const trailPressedAtRef = useRef(0);

    // Fits the trail between the controls. False for a trail not on the map.
    function frameTrail(trailId: string): boolean {
        const trail = trails.find((candidate) => candidate.id === trailId);
        if (!trail) return false;
        cameraRef.current?.setCamera({
            bounds: toMapboxBounds(trail.route),
            padding: toMapboxPadding(
                getTrailFocusPadding(insets, bottomOffset),
            ),
            animationDuration: TRAIL_FOCUS_DURATION,
            animationMode: "easeTo",
        });
        return true;
    }

    const frameTrailOnce = useEffectEvent(frameTrail);
    useEffect(() => {
        if (mapReady && framedTrail) frameTrailOnce(framedTrail.trailId);
    }, [framedTrail, mapReady]);

    // The compass: north up, the camera staying where it is. A running
    // hike's camera turns the map itself.
    const faceNorth = useEffectEvent(() => {
        if (hike && !hike.paused) return;
        cameraRef.current?.setCamera({
            heading: 0,
            animationDuration: NORTH_TURN_DURATION,
            animationMode: "easeTo",
        });
    });
    useEffect(() => {
        if (northRequest > 0) faceNorth();
    }, [northRequest]);

    const hikeCamera = useHikeCamera({
        hike,
        bottomOffset,
        onStopFollowing,
        onLeaveRail,
        // The ground under the walker's spot on screen.
        focusCoordinate: () =>
            coordinateAt(
                mapRef.current,
                width / 2,
                height * (1 - FOLLOW_FOCUS_FROM_BOTTOM),
            ),
        maxPitch: profile.followPitch,
        pace: profile.cameraPace,
        // Flat map: the tilt stays at its max.
        relief: terrain
            ? {
                  exaggeration: MAPBOX_TERRAIN_EXAGGERATION,
                  elevationAt: (lngLat) => elevationAt(mapRef.current, lngLat),
              }
            : undefined,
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
            frame: (route, padding, duration) =>
                cameraRef.current?.setCamera({
                    bounds: toMapboxBounds(route),
                    padding: toMapboxPadding(padding),
                    heading: 0,
                    pitch: 0,
                    animationDuration: duration,
                    animationMode: "easeTo",
                }),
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

    const focusedTrail = trails.find((trail) => trail.id === focusedTrailId);
    // iOS places the logo and attribution from the map's safe area already.
    const ornamentBottom =
        (Platform.OS === "ios" ? 0 : insets.bottom) + bottomOffset + 8;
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

    // Frames the trail, then reports the press. During a hike, the camera
    // belongs to the hike.
    function pressTrail(trailId: string, haptic: Haptics.ImpactFeedbackStyle) {
        if (hike || !frameTrail(trailId)) return;
        trailPressedAtRef.current = Date.now();
        void Haptics.impactAsync(haptic);
        onPressTrail?.(trailId);
    }

    async function handleLongPress(x: number, y: number) {
        const trailId = await trailAt(mapRef.current, x, y);
        if (trailId) pressTrail(trailId, Haptics.ImpactFeedbackStyle.Medium);
    }

    function reportViewport(
        bounds: { ne: number[]; sw: number[] },
        zoom: number,
    ) {
        onViewportChange?.({
            bounds: [bounds.sw[0], bounds.sw[1], bounds.ne[0], bounds.ne[1]],
            zoom,
        });
    }

    return (
        <View
            testID={mapReady ? "map-ready" : "map-loading"}
            style={styles.container}
            {...railDrag.panHandlers}
        >
            {/* No compass or scale bar: the app draws its own map chrome
                (MapControls). Mapbox's logo and attribution must stay
                visible, above the corner buttons. */}
            <MapView
                ref={mapRef}
                style={styles.map}
                styleURL={getMapboxStyleURL(mode)}
                scaleBarEnabled={false}
                compassEnabled={false}
                preferredFramesPerSecond={profile.framesPerSecond}
                scrollEnabled={freeMap}
                rotateEnabled={freeMap}
                pitchEnabled={freeMap}
                gestureSettings={freeMap ? undefined : railGestures}
                logoPosition={{ bottom: ornamentBottom, left: 8 }}
                attributionPosition={{ bottom: ornamentBottom, left: 96 }}
                onDidFinishLoadingMap={() => setMapReady(true)}
                onDidFinishLoadingStyle={() => setStyledMode(mode)}
                onCameraChanged={(state) => {
                    mapBearing.set(state.properties.heading);
                    bearing?.set(state.properties.heading);
                    hikeCamera.handleCamera(state.properties);
                    if (state.gestures.isGestureActive && !gestureRef.current) {
                        gestureRef.current = true;
                        hikeCamera.handleMoveStart(true);
                    }
                }}
                onMapIdle={(state) => {
                    const { bounds, zoom } = state.properties;
                    hikeCamera.handleMoveEnd(zoom, gestureRef.current);
                    gestureRef.current = false;
                    reportViewport(bounds, zoom);
                }}
                onMapLoadingError={reportLoadingError}
                onPress={() => {
                    // Already handled as a trail press.
                    if (
                        Date.now() - trailPressedAtRef.current <
                        SAME_TOUCH_MS
                    ) {
                        return;
                    }
                    onPressMap?.();
                }}
                onLongPress={(feature) => {
                    const { screenPointX, screenPointY } = feature.properties;
                    void handleLongPress(screenPointX, screenPointY);
                }}
            >
                <Camera
                    ref={cameraRef}
                    defaultSettings={INITIAL_VIEW}
                    minZoomLevel={hikeCamera.zoomRange.min}
                    maxZoomLevel={hikeCamera.zoomRange.max}
                />
                {terrain && <MapboxTerrain />}
                {/* The base map's own labels: during a hike, only those near
                    the walker, not to the horizon (style/hike-labels.ts).
                    None while another base map loads: the battery saver,
                    the settings or the network change it. */}
                {styledMode === mode &&
                    getLabelLayerFilters(mode, hike !== undefined).map(
                        (layer) => (
                            <SymbolLayer
                                key={`${mode}-${layer.id}`}
                                id={layer.id}
                                existing
                                // Changes the filter only, the style stays
                                // Mapbox's.
                                style={NO_STYLE_CHANGE}
                                filter={layer.filter as SymbolLayerFilter}
                            />
                        ),
                    )}
                <ShapeSource
                    id={TRAILS_SOURCE_ID}
                    shape={toTrailsGeoJSON(
                        trails,
                        highlightedTrailId,
                        focusedTrailId,
                    )}
                    // A finger is wider than a line.
                    hitbox={{
                        width: TRAIL_HIT_RADIUS * 2,
                        height: TRAIL_HIT_RADIUS * 2,
                    }}
                    onPress={(event) => {
                        const trailId = event.features
                            .map(getTrailId)
                            .find((id) => id !== null);
                        if (trailId) {
                            pressTrail(
                                trailId,
                                Haptics.ImpactFeedbackStyle.Light,
                            );
                        }
                    }}
                >
                    {getTrailLayers(mode).map((layer) => (
                        <MapboxLayerView
                            key={layer.id}
                            layer={toMapboxLayer(layer)}
                        />
                    ))}
                </ShapeSource>
                {/* The part of the hike already walked, over its trail. */}
                <ShapeSource id={HIKE_SOURCE_ID} shape={toHikeGeoJSON(hike)}>
                    {getHikeLayers().map((layer) => (
                        <MapboxLayerView
                            key={layer.id}
                            layer={toMapboxLayer(layer)}
                        />
                    ))}
                </ShapeSource>
                {/* As on the trail sheet's map: photo pins along the focused
                    trail, its end above them. */}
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
                {focusedTrail && focusedTrail.route.length > 0 && (
                    <MarkerView
                        coordinate={
                            focusedTrail.route[focusedTrail.route.length - 1]
                        }
                        allowOverlap
                    >
                        <RouteEndMarker color={focusedTrail.color} />
                    </MarkerView>
                )}
                {/* The walker, above everything else. */}
                {hike && (
                    <MarkerView coordinate={hike.position.lngLat} allowOverlap>
                        <HikePositionMarker
                            heading={hike.position.heading}
                            mapBearing={mapBearing}
                        />
                    </MarkerView>
                )}
            </MapView>
            <RailFocusMark store={hikeCamera.railFocus} />
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    map: { flex: 1 },
    railMark: {
        position: "absolute",
        width: RAIL_MARK_SIZE,
        height: RAIL_MARK_SIZE,
        borderRadius: RAIL_MARK_SIZE / 2,
        backgroundColor: withAlpha(mapOverlayColors.surface, 0.55),
        borderWidth: 1,
        borderColor: withAlpha(mapOverlayColors.foreground, 0.3),
    },
});
