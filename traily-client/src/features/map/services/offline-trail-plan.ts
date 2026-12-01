import type { MapMode } from "../style/map-styles";

type LngLat = [number, number];

/**
 * Lowest zoom of a trail's offline map: the tilted camera loads coarser
 * tiles towards the horizon, and the 3D terrain elevation tiles a few zooms
 * below the map's. They cover the area in a handful of tiles.
 */
export const OFFLINE_MIN_ZOOM = 6;
/**
 * Highest zoom of each base map, past which the map stretches the tiles:
 * the path's details on the relief map (vector, sharp when stretched), one
 * less for the satellite imagery, four times lighter at its finest zoom.
 */
export const OFFLINE_MAX_ZOOMS: Record<MapMode, number> = {
    topo: 16,
    satellite: 15,
};
/**
 * Highest zoom of the offline elevation tiles: enough for the 3D relief
 * along a trail, and much lighter than the zoom 14 loaded online.
 */
export const OFFLINE_ELEVATION_MAX_ZOOM = 12;
/** Room kept around the trail, in meters: a detour stays on the map. */
export const OFFLINE_MARGIN_M = 500;
/**
 * Offline packs kept on the device, the newest first: a few trails, with
 * their relief and one or two base maps each. Older ones are deleted.
 */
export const MAX_OFFLINE_PACKS = 8;

const PACK_PREFIX = "trail-";
/**
 * Version of what a trail map holds (zooms, area), in its name: a map saved
 * by an older version is deleted, not taken as complete.
 */
const PACK_VERSION = "v3";
const METERS_PER_DEGREE = 111_320;

/** What an offline map holds: one trail, in one base map, flat or in 3D. */
export interface OfflineTrailMap {
    trailId: string;
    mode: MapMode;
    terrain: boolean;
}

/** One pack of a trail's offline map, downloaded on its own. */
export interface OfflinePackPlan {
    name: string;
    /** Base map whose tiles the pack holds. */
    mode: MapMode;
    maxZoom: number;
    /** The pack holds the elevation tiles of the 3D relief too. */
    elevation: boolean;
}

/**
 * Packs of a trail's offline map: the base map shown
 * ("trail-v3-42-satellite"), then with the 3D relief shown, the elevation
 * tiles ("trail-v3-42-relief"), shared by both base maps. The relief pack
 * also lists the base map's coarser tiles, already saved by the first one:
 * a Mapbox pack always holds its style's.
 */
export function getOfflinePacks({
    trailId,
    mode,
    terrain,
}: OfflineTrailMap): OfflinePackPlan[] {
    const prefix = `${PACK_PREFIX}${PACK_VERSION}-${trailId}`;
    const packs: OfflinePackPlan[] = [
        {
            name: `${prefix}-${mode}`,
            mode,
            maxZoom: OFFLINE_MAX_ZOOMS[mode],
            elevation: false,
        },
    ];
    if (terrain) {
        packs.push({
            name: `${prefix}-relief`,
            mode,
            maxZoom: OFFLINE_ELEVATION_MAX_ZOOM,
            elevation: true,
        });
    }
    return packs;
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
 * Trail packs to delete: those of an older version, and past
 * `MAX_OFFLINE_PACKS`, the oldest ones; `keep` (the ones just asked for)
 * always stay. Packs not made by the trails are left alone.
 */
export function getPacksToDelete(packs: SavedPack[], keep: string[]): string[] {
    const current = `${PACK_PREFIX}${PACK_VERSION}-`;
    const trailPacks = packs.filter(
        ({ name }) => name.startsWith(PACK_PREFIX) && !keep.includes(name),
    );
    const outdated = trailPacks.filter(({ name }) => !name.startsWith(current));
    const others = trailPacks
        .filter(({ name }) => name.startsWith(current))
        .sort((a, b) => b.savedAt - a.savedAt);
    return [
        ...outdated.map(({ name }) => name),
        ...others
            .slice(Math.max(0, MAX_OFFLINE_PACKS - keep.length))
            .map(({ name }) => name),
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

/**
 * Share of a trail's offline map done, 0-100, while its pack `index` (of
 * `count`, downloaded in turn) is `percentage` done.
 */
export function getOverallPercentage(
    index: number,
    count: number,
    percentage: number,
): number {
    return (index * 100 + percentage) / count;
}
