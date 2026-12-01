import Mapbox, {
    type AtmosphereLayerStyle,
    type CircleLayerStyle,
} from "@rnmapbox/maps";
import { Platform } from "react-native";

import type { MapMode } from "./map-styles";
import {
    DEFAULT_HIKE_CAMERA_PACE,
    type HikeCameraPace,
} from "../components/hike-camera";

/**
 * Mapbox public token (`pk.…`, https://account.mapbox.com/), shipped in the
 * bundle like any EXPO_PUBLIC_ variable: the native maps draw with Mapbox.
 * Restrict it to the app in the Mapbox dashboard.
 */
export const MAPBOX_TOKEN = process.env.EXPO_PUBLIC_MAPBOX_TOKEN;

let tokenSet = false;

/**
 * Hands the token to Mapbox once, before the first map. Throws when it is
 * missing, for the map's error boundary to show.
 */
export function ensureMapboxToken() {
    if (tokenSet) return;
    if (!MAPBOX_TOKEN) {
        throw new Error(
            "EXPO_PUBLIC_MAPBOX_TOKEN is not set (see traily-client/.env)",
        );
    }
    void Mapbox.setAccessToken(MAPBOX_TOKEN);
    tokenSet = true;
}

/**
 * Mapbox style of each base map. `outdoors-v12` draws hiking paths,
 * contour lines and hillshade; `satellite-streets-v12` is the imagery with
 * roads and labels on top.
 */
const MAPBOX_STYLE_URLS: Record<MapMode, string> = {
    topo: "mapbox://styles/mapbox/outdoors-v12",
    satellite: "mapbox://styles/mapbox/satellite-streets-v12",
};

export function getMapboxStyleURL(mode: MapMode): string {
    return MAPBOX_STYLE_URLS[mode];
}

/**
 * Whether the map stands on a 3D terrain: when the 3D switch of the
 * settings is on and the profile allows it.
 */
export function hasTerrain(threeD: boolean, profile: MapboxProfile): boolean {
    return threeD && profile.terrain;
}

/** Mapbox's elevation tiles, raising the map into a 3D terrain. */
export const MAPBOX_DEM_URL = "mapbox://mapbox.mapbox-terrain-dem-v1";
export const MAPBOX_DEM_TILE_SIZE = 514;
export const MAPBOX_DEM_MAX_ZOOM = 14;
/** Above 1 to read the relief better from the walker's height. */
export const MAPBOX_TERRAIN_EXAGGERATION = 1.4;

/**
 * How the native maps draw: the default profile, or the battery saver's.
 * The settings' choices (base map, 3D) apply within it.
 */
export interface MapboxProfile {
    /**
     * Base map drawn whatever the one chosen, if any: satellite imagery
     * costs more tiles to load.
     */
    baseMap?: MapMode;
    /** 3D terrain, with its sky, when the 3D switch is on too. */
    terrain: boolean;
    /**
     * Most frames drawn per second. Android's 120 caps nothing in practice:
     * the prop can't go back to unset once given. iOS takes it as the
     * preferred rate too, not only the most: 120 would hold a ProMotion
     * screen at 120 Hz while the map moves.
     */
    framesPerSecond: number;
    /**
     * Tilt while following the walker: the steeper, the more tiles up to
     * the horizon.
     */
    followPitch: number;
    /** How often the hike camera moves on the rail. */
    cameraPace: HikeCameraPace;
}

/**
 * Default: the base map and 3D chosen in the settings (satellite and 3D
 * unless changed), at the device's frame rate.
 */
const DEFAULT_PROFILE: MapboxProfile = {
    terrain: true,
    // 60 on iOS: what an iPhone app draws at without opting into ProMotion.
    framesPerSecond: Platform.OS === "ios" ? 60 : 120,
    // Steeper than MapLibre allowed (60°): the relief ahead rises against
    // the sky.
    followPitch: 72,
    cameraPace: DEFAULT_HIKE_CAMERA_PACE,
};

/**
 * Battery saver: the relief base map, flat (no elevation tiles, no relief
 * to measure), 30 frames per second, a lower tilt (fewer tiles up to
 * the horizon), and rail moves sent less often.
 */
const SAVER_PROFILE: MapboxProfile = {
    baseMap: "topo",
    terrain: false,
    framesPerSecond: 30,
    followPitch: 60,
    cameraPace: { railSendMs: 50, railGlideMs: 75 },
};

export function getMapboxProfile(batterySaver: boolean): MapboxProfile {
    return batterySaver ? SAVER_PROFILE : DEFAULT_PROFILE;
}

/**
 * Mark of the point the camera looks at on the hike rail: small and faint,
 * flat on the ground, readable on both base maps.
 */
export const RAIL_FOCUS_STYLE: CircleLayerStyle = {
    circleRadius: 5,
    circleColor: "#ffffff",
    circleOpacity: 0.55,
    circleStrokeColor: "#1e1e2f",
    circleStrokeWidth: 1,
    circleStrokeOpacity: 0.3,
    circlePitchAlignment: "map",
};

/** Sky and haze on the horizon, which a steep tilt brings on screen. */
export const MAPBOX_ATMOSPHERE: AtmosphereLayerStyle = {
    color: "#dce8f5",
    highColor: "#6f9fd8",
    horizonBlend: 0.06,
    spaceColor: "#a9c8ec",
    range: [1, 12],
};

/**
 * Credits of the native maps: Mapbox's terms require its logo and this
 * attribution on every map, which the maps show themselves.
 */
export const MAPBOX_ATTRIBUTIONS = [
    "© Mapbox",
    "© OpenStreetMap contributors",
    "© Maxar (imagerie satellite)",
];
