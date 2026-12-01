import type { MapMode } from "../style/map-styles";

type LngLat = [number, number];

/**
 * Zooms of a trail's offline map: from the whole area (10) to the path's
 * details (16). Closer, the map stretches the zoom 16 tiles.
 */
export const OFFLINE_MIN_ZOOM = 10;
export const OFFLINE_MAX_ZOOM = 16;
/** Room kept around the trail, in meters: a detour stays on the map. */
export const OFFLINE_MARGIN_M = 500;
/**
 * Offline maps kept on the device, the newest first: a few trails, in one
 * or two base maps each. Older ones are deleted.
 */
export const MAX_OFFLINE_PACKS = 6;

const PACK_PREFIX = "trail-";
const METERS_PER_DEGREE = 111_320;

/** What an offline map holds: one trail, in one base map, flat or in 3D. */
export interface OfflineTrailMap {
    trailId: string;
    mode: MapMode;
    terrain: boolean;
}

/** "trail-42-satellite-3d": one offline map per trail, base map and 3D. */
export function getOfflinePackName({
    trailId,
    mode,
    terrain,
}: OfflineTrailMap): string {
    return `${PACK_PREFIX}${trailId}-${mode}${terrain ? "-3d" : ""}`;
}

/**
 * Area of a trail's offline map, `OFFLINE_MARGIN_M` around its route, as
 * Mapbox takes it: `[[east, north], [west, south]]`.
 */
export function getOfflineBounds(route: LngLat[]): [LngLat, LngLat] {
    let [west, south] = route[0];
    let [east, north] = route[0];
    for (const [lng, lat] of route) {
        west = Math.min(west, lng);
        east = Math.max(east, lng);
        south = Math.min(south, lat);
        north = Math.max(north, lat);
    }
    const dLat = OFFLINE_MARGIN_M / METERS_PER_DEGREE;
    const middle = ((south + north) / 2) * (Math.PI / 180);
    const dLng = OFFLINE_MARGIN_M / (METERS_PER_DEGREE * Math.cos(middle));
    return [
        [east + dLng, north + dLat],
        [west - dLng, south - dLat],
    ];
}

/** An offline map on the device: its name and when it was first saved. */
export interface SavedPack {
    name: string;
    savedAt: number;
}

/**
 * Trail maps to delete past `MAX_OFFLINE_PACKS`, the oldest ones; `keep`
 * (the one just asked for) always stays. Packs not made by the trails are
 * left alone.
 */
export function getPacksToDelete(packs: SavedPack[], keep: string): string[] {
    const others = packs
        .filter(({ name }) => name.startsWith(PACK_PREFIX) && name !== keep)
        .sort((a, b) => b.savedAt - a.savedAt);
    return others.slice(MAX_OFFLINE_PACKS - 1).map(({ name }) => name);
}
