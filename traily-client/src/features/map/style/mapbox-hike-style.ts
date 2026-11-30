import type { AtmosphereLayerStyle, LineLayerStyle } from "@rnmapbox/maps";

/** Mapbox's style expression type, which the package doesn't export. */
type Expression = Extract<
    NonNullable<LineLayerStyle["lineWidth"]>,
    readonly unknown[]
>;

/**
 * POC: the hike view drawn by Mapbox, for its 3D terrain, which MapLibre
 * Native lacks. Public token (`pk.…`) from https://account.mapbox.com/,
 * shipped in the bundle like any EXPO_PUBLIC_ variable. Without it, the
 * hike stays on the MapLibre map.
 */
export const MAPBOX_TOKEN = process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
export const MAPBOX_HIKE_ENABLED = Boolean(MAPBOX_TOKEN);

/** Satellite imagery with roads and labels, draped on the terrain. */
export const MAPBOX_STYLE_URL = "mapbox://styles/mapbox/satellite-streets-v12";

/** Mapbox's elevation tiles, raising the map into a 3D terrain. */
export const MAPBOX_DEM_URL = "mapbox://mapbox.mapbox-terrain-dem-v1";
export const MAPBOX_DEM_TILE_SIZE = 514;
export const MAPBOX_DEM_MAX_ZOOM = 14;
/** Above 1 to read the relief better from the walker's height. */
export const MAPBOX_TERRAIN_EXAGGERATION = 1.4;

/**
 * Tilt while following: steeper than on MapLibre (60° at most), the
 * relief ahead rising against the sky.
 */
export const MAPBOX_FOLLOW_PITCH = 72;

/** Sky and haze on the horizon, which the steep tilt brings on screen. */
export const MAPBOX_ATMOSPHERE: AtmosphereLayerStyle = {
    color: "#dce8f5",
    highColor: "#6f9fd8",
    horizonBlend: 0.06,
    spaceColor: "#a9c8ec",
    range: [1, 12],
};

const ROUND: LineLayerStyle = { lineCap: "round", lineJoin: "round" };

function byZoom(from: number, to: number): Expression {
    return ["interpolate", ["linear"], ["zoom"], 12, from, 18, to];
}

/** The picked trail: white casing under the trail's own color. */
export const MAPBOX_ROUTE_CASING: LineLayerStyle = {
    ...ROUND,
    lineColor: "#ffffff",
    lineWidth: byZoom(5, 12),
    lineOpacity: 0.9,
};
export function getMapboxRouteLine(color: string): LineLayerStyle {
    return { ...ROUND, lineColor: color, lineWidth: byZoom(3, 8) };
}

/** Same colors as the MapLibre hike layers (see `getHikeLayers`). */
export const MAPBOX_WALKED_LINE: LineLayerStyle = {
    ...ROUND,
    lineColor: "#9d9daa",
    lineWidth: byZoom(3, 8),
};
export const MAPBOX_TRACK_CASING: LineLayerStyle = {
    ...ROUND,
    lineColor: "#ffffff",
    lineWidth: byZoom(3, 6),
    lineOpacity: 0.9,
};
export const MAPBOX_TRACK_LINE: LineLayerStyle = {
    ...ROUND,
    lineColor: "#2f6fe0",
    lineWidth: byZoom(1.5, 3),
};

/** Red of the trail when it has no difficulty color. */
export const MAPBOX_DEFAULT_ROUTE_COLOR = "#ff3b30";
