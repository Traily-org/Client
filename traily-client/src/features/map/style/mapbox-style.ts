import Mapbox, { type AtmosphereLayerStyle } from "@rnmapbox/maps";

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
 * Whether the map stands on a 3D terrain: never with 3D turned off in the
 * settings, always during a hike, and outside one unless the profile keeps
 * the map flat.
 */
export function hasTerrain(
    threeD: boolean,
    hiking: boolean,
    profile: MapboxProfile,
): boolean {
    return threeD && (hiking || profile.exploreTerrain);
}

/** Mapbox's elevation tiles, raising the map into a 3D terrain. */
export const MAPBOX_DEM_URL = "mapbox://mapbox.mapbox-terrain-dem-v1";
export const MAPBOX_DEM_TILE_SIZE = 514;
/** Above 1 to read the relief better from the walker's height. */
export const MAPBOX_TERRAIN_EXAGGERATION = 1.4;

/** How much the native maps draw: in full, or lighter to save battery. */
export interface MapboxProfile {
    /**
     * Most frames drawn per second. The full profile's 120 caps nothing
     * in practice: the prop can't go back to unset once given.
     */
    framesPerSecond: number;
    /**
     * Tilt while following the walker: the steeper, the more tiles up to
     * the horizon.
     */
    followPitch: number;
    /** Sky and haze on the horizon. */
    atmosphere: boolean;
    /** Zoom of the finest elevation tiles: past it, they are stretched. */
    demMaxZoom: number;
    /**
     * 3D terrain for the relief base maps outside a hike. Without it,
     * only a hike raises the terrain.
     */
    exploreTerrain: boolean;
    /** How often the hike camera measures the relief and moves. */
    cameraPace: HikeCameraPace;
    /**
     * Base map drawn whatever the one chosen: satellite imagery, loaded
     * with fewer and coarser tiles, looks patchy.
     */
    baseMap?: MapMode;
}

const FULL_PROFILE: MapboxProfile = {
    framesPerSecond: 120,
    // Steeper than MapLibre allowed (60°): the relief ahead rises against
    // the sky.
    followPitch: 72,
    atmosphere: true,
    demMaxZoom: 14,
    exploreTerrain: true,
    cameraPace: DEFAULT_HIKE_CAMERA_PACE,
};

/**
 * Battery saver: the relief base map, fewer frames, a lower tilt and
 * coarser relief (fewer tiles to load and draw), a plain sky, a flat map
 * outside a hike, and a hike camera that measures and moves less often.
 */
const SAVER_PROFILE: MapboxProfile = {
    baseMap: "topo",
    framesPerSecond: 30,
    followPitch: 60,
    atmosphere: false,
    demMaxZoom: 12,
    exploreTerrain: false,
    cameraPace: {
        reliefEverySteps: 2,
        railReliefMs: 1000,
        railSendMs: 50,
        railGlideMs: 75,
    },
};

export function getMapboxProfile(batterySaver: boolean): MapboxProfile {
    return batterySaver ? SAVER_PROFILE : FULL_PROFILE;
}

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
