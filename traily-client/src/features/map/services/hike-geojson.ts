import type { MapHike } from "../types";

/** Which line of the hike a feature draws, read by the hike layers. */
export type HikeLineKind = "walked" | "track" | "rejoin";

export interface HikeFeatureCollection {
    type: "FeatureCollection";
    features: {
        type: "Feature";
        properties: { kind: HikeLineKind };
        geometry: { type: "LineString"; coordinates: [number, number][] };
    }[];
}

/**
 * Data of the hike source: the part of the route already walked, the
 * walker's own track above it, a line per stretch between pauses, and off the route, the way back to it. A
 * line needs two points: each one shows once the walker has moved, and
 * nothing shows without a hike.
 */
export function toHikeGeoJSON(
    hike:
        | Pick<MapHike, "walkedRoute" | "track" | "position" | "rejoin">
        | undefined,
): HikeFeatureCollection {
    if (!hike) return { type: "FeatureCollection", features: [] };
    const lines: [HikeLineKind, [number, number][]][] = [
        ["walked", hike.walkedRoute],
        ...hike.track.map((stretch): [HikeLineKind, [number, number][]] => [
            "track",
            stretch,
        ]),
        ["rejoin", hike.rejoin ? [hike.position.lngLat, hike.rejoin] : []],
    ];
    return {
        type: "FeatureCollection",
        features: lines
            .filter(([, coordinates]) => coordinates.length >= 2)
            .map(([kind, coordinates]) => ({
                type: "Feature",
                properties: { kind },
                geometry: { type: "LineString", coordinates },
            })),
    };
}
