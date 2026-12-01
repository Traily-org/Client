import { mapOverlayColors } from "@/constants/theme-colors";

/**
 * MapTiler API key (free tier: https://cloud.maptiler.com/account/keys/).
 * Restrict it to the app's origins/bundle IDs in the MapTiler dashboard —
 * it ships in the client bundle like any EXPO_PUBLIC_ variable.
 */
export const MAPTILER_KEY = process.env.EXPO_PUBLIC_MAPTILER_KEY;

/**
 * Shows MapTiler's legal notices on the map: their logo (mandatory on the
 * free plan) and an always-visible, readable text attribution (terms §6.1,
 * §6.7) instead of MapLibre's collapsible one. On unless explicitly set to
 * "false" — only do that with a paid plan / written MapTiler agreement.
 */
export const SHOW_MAPTILER_LEGAL_NOTICES =
    process.env.EXPO_PUBLIC_MAPTILER_LEGAL_NOTICES !== "false";

export const MAPTILER_HOME_URL = "https://www.maptiler.com";

/** Text credits required on every map, with the links MapTiler asks for. */
export const MAP_ATTRIBUTIONS = [
    { label: "© MapTiler", url: "https://www.maptiler.com/copyright/" },
    {
        label: "© OpenStreetMap contributors",
        url: "https://www.openstreetmap.org/copyright",
    },
] as const;

/** Base map: relief (topographic) or satellite imagery. */
export type MapMode = "topo" | "satellite";

/**
 * MapTiler map IDs backing each mode on the web. `topo-v2` draws hiking
 * paths, contour lines and hillshade; `hybrid` is satellite imagery with
 * labels and roads on top, which `satellite` shades by the terrain (see
 * `addReliefShading`).
 */
const MAPTILER_MAP_IDS: Record<MapMode, string> = {
    topo: "topo-v2",
    satellite: "hybrid",
};

/**
 * Loosely typed on purpose: not typed against either package's real
 * `StyleSpecification` for the same reason as `getMapStyle` below.
 */
type StyleJSON = {
    version: number;
    sources: Record<string, unknown>;
    layers: unknown[];
    [key: string]: unknown;
};

/** `[longitude, latitude]` points of a route line, start first. */
export type RouteLine = [number, number][];

/** Color of route lines, and of the markers at their ends. */
export const ROUTE_COLOR = "#d1263f";

// Brighter red on satellite imagery, where the darker one gets lost.
const ROUTE_COLORS: Record<MapMode, string> = {
    topo: ROUTE_COLOR,
    satellite: "#ff3b30",
};

/** GeoJSON source of the route on the trail sheet's map. */
export const ROUTE_SOURCE_ID = "route";

/**
 * Layers drawing a route on the trail sheet's map: a white casing under the
 * line, in `color` (the mode's red by default).
 */
export function getRouteLayers(
    mode: MapMode,
    color = ROUTE_COLORS[mode],
): TrailLayer[] {
    const layout = { "line-join": "round", "line-cap": "round" };
    const lines = ["==", ["geometry-type"], "LineString"];
    return [
        {
            id: "route-casing",
            type: "line",
            source: ROUTE_SOURCE_ID,
            minzoom: 0,
            filter: lines,
            layout,
            paint: {
                "line-color": "#ffffff",
                "line-width": [
                    "interpolate",
                    ["linear"],
                    ["zoom"],
                    10,
                    5,
                    18,
                    10,
                ],
                "line-opacity": 0.9,
            },
        },
        {
            id: "route-line",
            type: "line",
            source: ROUTE_SOURCE_ID,
            minzoom: 0,
            filter: lines,
            layout,
            paint: {
                "line-color": color,
                "line-width": [
                    "interpolate",
                    ["linear"],
                    ["zoom"],
                    10,
                    3,
                    18,
                    6,
                ],
            },
        },
    ];
}

/** Sources of the terrain cues in `satellite` mode, on the web. */
const RELIEF_SOURCE_ID = "traily-relief";
const CONTOURS_SOURCE_ID = "traily-contours";

/**
 * Hillshade drawn over the satellite imagery: the slopes facing away from
 * the light darken and the ridges stand out, while the photo still shows
 * through. A flat shading, not a 3D terrain: MapLibre Native has none.
 * The elevation tiles stop at zoom 14 (30 m data): stretched further, the
 * shading turns into soft blobs that don't match the photo, so it fades
 * out as the contour lines take over.
 */
const RELIEF_LAYER = {
    id: "traily-relief",
    type: "hillshade",
    source: RELIEF_SOURCE_ID,
    paint: {
        "hillshade-exaggeration": [
            "interpolate",
            ["linear"],
            ["zoom"],
            10,
            0.6,
            14,
            0.5,
            16.5,
            0,
        ],
        "hillshade-shadow-color": "rgba(20, 24, 40, 0.6)",
        "hillshade-highlight-color": "rgba(255, 255, 255, 0.22)",
        "hillshade-accent-color": "rgba(20, 24, 40, 0.35)",
    },
};

/**
 * Contour lines over the imagery, for the relief up close: drawn as vector
 * lines, they stay sharp at any zoom and follow every fold of the ground,
 * bunching up on the steep slopes. Faint white so the photo stays first,
 * every fifth line (`nth_line` 5 or 10) a little stronger.
 */
function getContourLayers() {
    const index = ["in", ["get", "nth_line"], ["literal", [5, 10]]];
    const base = {
        type: "line",
        source: CONTOURS_SOURCE_ID,
        "source-layer": "contour",
        minzoom: 12,
        layout: { "line-join": "round" },
    };
    return [
        {
            ...base,
            id: "traily-contour",
            filter: ["!", index],
            paint: {
                "line-color": "#ffffff",
                "line-opacity": [
                    "interpolate",
                    ["linear"],
                    ["zoom"],
                    12,
                    0,
                    14,
                    0.22,
                    17,
                    0.35,
                ],
                "line-width": [
                    "interpolate",
                    ["linear"],
                    ["zoom"],
                    13,
                    0.6,
                    18,
                    1.4,
                ],
            },
        },
        {
            ...base,
            id: "traily-contour-index",
            filter: index,
            paint: {
                "line-color": "#ffffff",
                "line-opacity": [
                    "interpolate",
                    ["linear"],
                    ["zoom"],
                    12,
                    0.25,
                    14,
                    0.4,
                    17,
                    0.55,
                ],
                "line-width": [
                    "interpolate",
                    ["linear"],
                    ["zoom"],
                    12,
                    0.8,
                    18,
                    2.2,
                ],
            },
        },
    ];
}

/**
 * Adds the terrain cues to a satellite style, right above the imagery and
 * under the roads and labels: the hillshade from afar, the contour lines up
 * close. Both from MapTiler (Terrain RGB, Contours), credited like the rest
 * of MapTiler's data.
 */
function addReliefShading(style: StyleJSON, key: string): StyleJSON {
    const layers = [...style.layers];
    const imagery = layers.findLastIndex(
        (layer) => (layer as { type?: string }).type === "raster",
    );
    layers.splice(imagery + 1, 0, RELIEF_LAYER, ...getContourLayers());
    return {
        ...style,
        sources: {
            ...style.sources,
            [RELIEF_SOURCE_ID]: {
                type: "raster-dem",
                url: `https://api.maptiler.com/tiles/terrain-rgb-v2/tiles.json?key=${key}`,
                tileSize: 512,
            },
            [CONTOURS_SOURCE_ID]: {
                type: "vector",
                url: `https://api.maptiler.com/tiles/contours-v2/tiles.json?key=${key}`,
            },
        },
        layers,
    };
}

const styleCache = new Map<MapMode, Promise<StyleJSON>>();

function fetchMapTilerStyle(mode: MapMode): Promise<StyleJSON> {
    const cached = styleCache.get(mode);
    if (cached) return cached;

    const key = MAPTILER_KEY;
    if (!key) {
        throw new Error(
            "EXPO_PUBLIC_MAPTILER_KEY is not set (see traily-client/.env)",
        );
    }
    const url = `https://api.maptiler.com/maps/${MAPTILER_MAP_IDS[mode]}/style.json?key=${key}`;
    const request = fetch(url).then(async (response) => {
        if (!response.ok) {
            throw new Error(
                `MapTiler style "${MAPTILER_MAP_IDS[mode]}" failed to load (HTTP ${response.status})`,
            );
        }
        const style = (await response.json()) as StyleJSON;
        return mode === "satellite" ? addReliefShading(style, key) : style;
    });
    // Don't cache a failure — let the next mode switch retry.
    request.catch(() => styleCache.delete(mode));
    styleCache.set(mode, request);
    return request;
}

/**
 * Resolves to a plain style spec object for the given mode, for the web
 * map (`maplibre-gl`; the native maps draw Mapbox's styles, see
 * `mapbox-style`): the MapTiler style, with `route` appended on top as a
 * GeoJSON source and its line layers when given, in `routeColor` (the
 * mode's red by default). Fetched (rather than handing the map the style
 * URL) so the route can be part of the style itself. Loosely typed: cast to
 * `maplibre-gl`'s `StyleSpecification` at the call site.
 */
export async function getMapStyle(
    mode: MapMode,
    route?: RouteLine,
    routeColor?: string,
) {
    const style = await fetchMapTilerStyle(mode);
    // A fresh object each time: the cached one is shared by every map.
    if (!route) {
        return {
            ...style,
            sources: { ...style.sources },
            layers: [...style.layers],
        };
    }
    return {
        ...style,
        sources: {
            ...style.sources,
            [ROUTE_SOURCE_ID]: {
                type: "geojson",
                data: {
                    type: "Feature",
                    properties: {},
                    geometry: { type: "LineString", coordinates: route },
                },
            },
        },
        layers: [...style.layers, ...getRouteLayers(mode, routeColor)],
    };
}

/** GeoJSON source of the trails drawn on the home map. */
export const TRAILS_SOURCE_ID = "trails";

/** Zoomed out further, only the start of each trail shows. */
export const TRAIL_ROUTE_MIN_ZOOM = 10;
/** Zoomed out further, the trails are hidden: too many dots to read. */
const TRAIL_START_MIN_ZOOM = 7;

/**
 * Layer of the trails or hike source, in the style spec format both
 * platforms take.
 * Loosely typed for the same reason as `getMapStyle`: cast at the call site.
 */
export interface TrailLayer {
    id: string;
    type: "line" | "circle";
    source: string;
    minzoom: number;
    filter: unknown[];
    layout?: Record<string, unknown>;
    paint: Record<string, unknown>;
}

/** The highlighted or focused trail's line is wider. */
function byEmphasis(emphasized: unknown, other: unknown) {
    return [
        "case",
        ["any", ["get", "focused"], ["get", "highlighted"]],
        emphasized,
        other,
    ];
}

/** Opacity of a trail: faded back while another one has the focus. */
function byFocus(focused: number, dimmed: number, other: number) {
    return [
        "case",
        ["get", "focused"],
        focused,
        ["get", "dimmed"],
        dimmed,
        other,
    ];
}

/**
 * Layers drawing the trails source: each route as a line with a white
 * casing, like the trail sheet's map, and its start as a dot, in the
 * trail's own color (its difficulty) or the mode's red. Zoomed out,
 * the dot is filled in the route color; once the routes show, it becomes a
 * ring, as on the trail sketches. While a trail has the focus, it is drawn
 * wider and the others fade back.
 */
export function getTrailLayers(mode: MapMode): TrailLayer[] {
    const color = ["coalesce", ["get", "color"], ROUTE_COLORS[mode]];
    const lines = ["==", ["geometry-type"], "LineString"];
    const layout = { "line-join": "round", "line-cap": "round" };
    return [
        {
            id: "trails-casing",
            type: "line",
            source: TRAILS_SOURCE_ID,
            minzoom: TRAIL_ROUTE_MIN_ZOOM,
            filter: lines,
            layout,
            paint: {
                "line-color": "#ffffff",
                "line-width": [
                    "interpolate",
                    ["linear"],
                    ["zoom"],
                    TRAIL_ROUTE_MIN_ZOOM,
                    byEmphasis(7, 4),
                    16,
                    byEmphasis(12, 8),
                ],
                "line-opacity": byFocus(0.95, 0.3, 0.85),
            },
        },
        {
            id: "trails-line",
            type: "line",
            source: TRAILS_SOURCE_ID,
            minzoom: TRAIL_ROUTE_MIN_ZOOM,
            filter: lines,
            layout,
            paint: {
                "line-color": color,
                "line-width": [
                    "interpolate",
                    ["linear"],
                    ["zoom"],
                    TRAIL_ROUTE_MIN_ZOOM,
                    byEmphasis(4, 2),
                    16,
                    byEmphasis(8, 5),
                ],
                "line-opacity": byFocus(1, 0.35, 0.85),
            },
        },
        {
            id: "trails-start",
            type: "circle",
            source: TRAILS_SOURCE_ID,
            minzoom: TRAIL_START_MIN_ZOOM,
            filter: ["==", ["geometry-type"], "Point"],
            paint: {
                "circle-radius": [
                    "interpolate",
                    ["linear"],
                    ["zoom"],
                    TRAIL_START_MIN_ZOOM,
                    3.5,
                    TRAIL_ROUTE_MIN_ZOOM,
                    5,
                    16,
                    6,
                ],
                "circle-color": [
                    "step",
                    ["zoom"],
                    color,
                    TRAIL_ROUTE_MIN_ZOOM,
                    "#ffffff",
                ],
                "circle-stroke-color": [
                    "step",
                    ["zoom"],
                    "#ffffff",
                    TRAIL_ROUTE_MIN_ZOOM,
                    color,
                ],
                "circle-stroke-width": [
                    "step",
                    ["zoom"],
                    2,
                    TRAIL_ROUTE_MIN_ZOOM,
                    3,
                ],
                "circle-opacity": byFocus(1, 0.4, 1),
                "circle-stroke-opacity": byFocus(1, 0.4, 1),
            },
        },
    ];
}

/** Layers a touch on the map can pick a trail from. */
export const TRAIL_TOUCH_LAYER_IDS = ["trails-line", "trails-start"];

/** GeoJSON source of the hike in progress: the part already walked. */
export const HIKE_SOURCE_ID = "hike";

/** Part of the route already walked: faded, whatever the trail's color. */
const WALKED_COLOR = "#9d9daa";
/** The walker's own track: apart from every difficulty color. */
const TRACK_COLOR = "#2f6fe0";
/** Way back to the route: the off-trail banner's color. */
const REJOIN_COLOR = mapOverlayColors.warning;

/**
 * Layers drawing the hike source above the trails: the part of the route
 * already walked, as wide as the picked trail's line so it covers it
 * exactly, over the same white casing; off the route, dots leading back to
 * it; then the walker's own track, a thin line with a white edge, detours
 * included.
 */
export function getHikeLayers(): TrailLayer[] {
    const layout = { "line-join": "round", "line-cap": "round" };
    const track = ["==", ["get", "kind"], "track"];
    return [
        {
            id: "hike-walked",
            type: "line",
            source: HIKE_SOURCE_ID,
            minzoom: TRAIL_ROUTE_MIN_ZOOM,
            filter: ["==", ["get", "kind"], "walked"],
            layout,
            paint: {
                "line-color": WALKED_COLOR,
                "line-width": [
                    "interpolate",
                    ["linear"],
                    ["zoom"],
                    TRAIL_ROUTE_MIN_ZOOM,
                    4,
                    16,
                    8,
                ],
            },
        },
        {
            id: "hike-rejoin",
            type: "line",
            source: HIKE_SOURCE_ID,
            minzoom: TRAIL_ROUTE_MIN_ZOOM,
            filter: ["==", ["get", "kind"], "rejoin"],
            layout,
            paint: {
                "line-color": REJOIN_COLOR,
                "line-width": [
                    "interpolate",
                    ["linear"],
                    ["zoom"],
                    TRAIL_ROUTE_MIN_ZOOM,
                    3,
                    16,
                    6,
                ],
                // Round caps turn zero-length dashes into dots, two line
                // widths apart.
                "line-dasharray": [0, 2],
            },
        },
        {
            id: "hike-track-casing",
            type: "line",
            source: HIKE_SOURCE_ID,
            minzoom: TRAIL_ROUTE_MIN_ZOOM,
            filter: track,
            layout,
            paint: {
                "line-color": "#ffffff",
                "line-width": [
                    "interpolate",
                    ["linear"],
                    ["zoom"],
                    TRAIL_ROUTE_MIN_ZOOM,
                    3,
                    16,
                    6,
                ],
                "line-opacity": 0.9,
            },
        },
        {
            id: "hike-track",
            type: "line",
            source: HIKE_SOURCE_ID,
            minzoom: TRAIL_ROUTE_MIN_ZOOM,
            filter: track,
            layout,
            paint: {
                "line-color": TRACK_COLOR,
                "line-width": [
                    "interpolate",
                    ["linear"],
                    ["zoom"],
                    TRAIL_ROUTE_MIN_ZOOM,
                    1.5,
                    16,
                    3,
                ],
            },
        },
    ];
}
