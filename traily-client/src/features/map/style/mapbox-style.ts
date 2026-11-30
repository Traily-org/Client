import Mapbox, { type AtmosphereLayerStyle } from "@rnmapbox/maps";

import type { MapMode } from "./map-styles";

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
    trail: "mapbox://styles/mapbox/outdoors-v12",
    satellite: "mapbox://styles/mapbox/satellite-streets-v12",
    "satellite-relief": "mapbox://styles/mapbox/satellite-streets-v12",
    topo: "mapbox://styles/mapbox/outdoors-v12",
};

export function getMapboxStyleURL(mode: MapMode): string {
    return MAPBOX_STYLE_URLS[mode];
}

/**
 * Base maps drawn on a 3D terrain. The others stay flat until a hike
 * starts: the hike view always raises the terrain.
 */
const TERRAIN_MODES: ReadonlySet<MapMode> = new Set([
    "satellite-relief",
    "topo",
]);

export function hasTerrain(mode: MapMode, hiking: boolean): boolean {
    return hiking || TERRAIN_MODES.has(mode);
}

/** Mapbox's elevation tiles, raising the map into a 3D terrain. */
export const MAPBOX_DEM_URL = "mapbox://mapbox.mapbox-terrain-dem-v1";
export const MAPBOX_DEM_TILE_SIZE = 514;
export const MAPBOX_DEM_MAX_ZOOM = 14;
/** Above 1 to read the relief better from the walker's height. */
export const MAPBOX_TERRAIN_EXAGGERATION = 1.4;

/**
 * Tilt while following the walker: steeper than MapLibre allowed (60°),
 * the relief ahead rising against the sky.
 */
export const MAPBOX_FOLLOW_PITCH = 72;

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
