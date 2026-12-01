import type { MapMode } from "../style/map-styles";

type LngLat = [number, number];

/**
 * Zooms of a trail's offline map, up to the path's details (16): closer,
 * the map stretches the zoom 16 tiles. From 6: the tilted camera loads
 * coarser tiles towards the horizon, and the 3D terrain elevation tiles a
 * few zooms below the map's. They cover the area in a handful of tiles.
 */
export const OFFLINE_MIN_ZOOM = 6;
export const OFFLINE_MAX_ZOOM = 16;
/** Room kept around the trail, in meters: a detour stays on the map. */
export const OFFLINE_MARGIN_M = 500;
/**
 * Offline maps kept on the device, the newest first: a few trails, in one
 * or two base maps each. Older ones are deleted.
 */
export const MAX_OFFLINE_PACKS = 6;

const PACK_PREFIX = "trail-";
/**
 * Version of what a trail map holds (zooms, area), in its name: a map saved
 * by an older version is deleted, not taken as complete.
 */
const PACK_VERSION = "v2";
const METERS_PER_DEGREE = 111_320;

/** What an offline map holds: one trail, in one base map, flat or in 3D. */
export interface OfflineTrailMap {
    trailId: string;
    mode: MapMode;
    terrain: boolean;
}

/** "trail-v2-42-satellite-3d": one offline map per trail, base map and 3D. */
export function getOfflinePackName({
    trailId,
    mode,
    terrain,
}: OfflineTrailMap): string {
    return `${PACK_PREFIX}${PACK_VERSION}-${trailId}-${mode}${terrain ? "-3d" : ""}`;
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
 * Trail maps to delete: those of an older version, and past
 * `MAX_OFFLINE_PACKS`, the oldest ones; `keep` (the one just asked for)
 * always stays. Packs not made by the trails are left alone.
 */
export function getPacksToDelete(packs: SavedPack[], keep: string): string[] {
    const current = `${PACK_PREFIX}${PACK_VERSION}-`;
    const trailPacks = packs.filter(
        ({ name }) => name.startsWith(PACK_PREFIX) && name !== keep,
    );
    const outdated = trailPacks.filter(({ name }) => !name.startsWith(current));
    const others = trailPacks
        .filter(({ name }) => name.startsWith(current))
        .sort((a, b) => b.savedAt - a.savedAt);
    return [
        ...outdated.map(({ name }) => name),
        ...others.slice(MAX_OFFLINE_PACKS - 1).map(({ name }) => name),
    ];
}

/** Counts a download reports, all optional: each platform gives its own. */
export interface PackCounts {
    percentage?: number | null;
    completedResourceCount?: number;
    completedResourceSize?: number;
    erroredResourceCount?: number;
    requiredResourceCount?: number;
}

/**
 * "12.4 MB, 245/245 resources, 3 failed, 18 s", for the development log:
 * what a trail map costs in data and time.
 */
export function describePackCounts(
    counts: PackCounts,
    elapsedMs: number | null,
): string {
    const parts: string[] = [];
    if (counts.completedResourceSize !== undefined) {
        parts.push(
            `${(counts.completedResourceSize / 1_000_000).toFixed(1)} MB`,
        );
    }
    if (counts.completedResourceCount !== undefined) {
        const required =
            counts.requiredResourceCount !== undefined
                ? `/${counts.requiredResourceCount}`
                : "";
        parts.push(`${counts.completedResourceCount}${required} resources`);
    }
    if (counts.erroredResourceCount) {
        parts.push(`${counts.erroredResourceCount} failed`);
    }
    if (elapsedMs !== null) parts.push(`${Math.round(elapsedMs / 1000)} s`);
    return parts.join(", ");
}
