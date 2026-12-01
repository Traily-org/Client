import type { MapMode } from "../style/map-styles";

type LngLat = [number, number];

/**
 * Lowest zoom of each base map offline: the tilted camera loads coarser
 * tiles towards the horizon. Mapbox packs the coarse tiles over hundreds of
 * kilometers around: light for the relief map (vector), tens of megabytes
 * of satellite imagery, whose horizon stays blurry offline instead.
 */
export const OFFLINE_MIN_ZOOMS: Record<MapMode, number> = {
    topo: 6,
    satellite: 10,
};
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
/**
 * Lowest zoom of the offline elevation tiles: the 3D terrain loads them a
 * few zooms below the map's, coarser still towards the horizon.
 */
export const OFFLINE_ELEVATION_MIN_ZOOM = 6;
/** Room kept around the trail, in meters: a detour stays on the map. */
export const OFFLINE_MARGIN_M = 500;
/**
 * Offline packs kept on the device, the newest first: a few trails, with
 * their relief and one or two base maps each. Older ones are deleted.
 */
export const MAX_OFFLINE_PACKS = 8;
/**
 * A trail's offline map unused for this long is deleted, in ms: kept for a
 * coming hike, not forever.
 */
export const OFFLINE_MAP_EXPIRY_MS = 30 * 24 * 60 * 60 * 1000;

const PACK_PREFIX = "trail-";
/**
 * Version of what a trail map holds (zooms, area), in its name: a map saved
 * by an older version is deleted, not taken as complete.
 */
const PACK_VERSION = "v4";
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
    minZoom: number;
    maxZoom: number;
    /** The pack holds the elevation tiles of the 3D relief too. */
    elevation: boolean;
}

/**
 * Packs of a trail's offline map: the base map shown
 * ("trail-v4-42-satellite"), then with the 3D relief shown, the elevation
 * tiles ("trail-v4-42-relief"), shared by both base maps. A Mapbox pack
 * always holds its style's tiles too: the relief pack takes the relief
 * map's, light, which the satellite imagery at the same zooms wouldn't be.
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
            minZoom: OFFLINE_MIN_ZOOMS[mode],
            maxZoom: OFFLINE_MAX_ZOOMS[mode],
            elevation: false,
        },
    ];
    if (terrain) {
        packs.push({
            name: `${prefix}-relief`,
            mode: "topo",
            minZoom: OFFLINE_ELEVATION_MIN_ZOOM,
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

/** An offline pack on the device: its name, trail and first save. */
export interface SavedPack {
    name: string;
    /** Unknown for a pack saved without it. */
    trailId?: string;
    savedAt: number;
}

/** Whether a pack belongs to the trail maps (not to another use). */
export function isTrailPack(name: string): boolean {
    return name.startsWith(PACK_PREFIX);
}

/**
 * Trail packs to delete: those of an older version, those unused for
 * `OFFLINE_MAP_EXPIRY_MS` at `now`, and past `MAX_OFFLINE_PACKS`, the
 * least recently used. A trail was last used when its map last showed as
 * saved (`lastUsedAt`, by trail), or failing that, when first saved.
 * `keep` (the ones just asked for) always stay. Packs not made by the
 * trails are left alone.
 */
export function getPacksToDelete(
    packs: SavedPack[],
    keep: string[],
    now: number,
    lastUsedAt: Record<string, number>,
): string[] {
    const current = `${PACK_PREFIX}${PACK_VERSION}-`;
    const usedAt = (pack: SavedPack) =>
        Math.max(
            pack.savedAt,
            (pack.trailId !== undefined && lastUsedAt[pack.trailId]) || 0,
        );
    const trailPacks = packs.filter(
        ({ name }) => isTrailPack(name) && !keep.includes(name),
    );
    const outdated = trailPacks.filter(({ name }) => !name.startsWith(current));
    const expired = trailPacks.filter(
        (pack) =>
            pack.name.startsWith(current) &&
            now - usedAt(pack) >= OFFLINE_MAP_EXPIRY_MS,
    );
    const others = trailPacks
        .filter(
            (pack) => pack.name.startsWith(current) && !expired.includes(pack),
        )
        .sort((a, b) => usedAt(b) - usedAt(a));
    return [
        ...outdated.map(({ name }) => name),
        ...expired.map(({ name }) => name),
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

/**
 * Rough size of a trail's offline map, measured around Annecy: a trail
 * near one already saved costs much less, its tiles being shared.
 */
export const OFFLINE_MAP_SIZES: Record<MapMode, string> = {
    topo: "≈ 50 Mo",
    satellite: "≈ 100 à 150 Mo",
};
/** What the 3D relief adds. */
export const OFFLINE_RELIEF_SIZE = "≈ 30 Mo";

/** "241 Mo", "1,2 Go": room taken on the device. */
export function formatStorage(bytes: number): string {
    const megabytes = bytes / 1_000_000;
    if (megabytes < 1000) return `${Math.round(megabytes)} Mo`;
    return `${(megabytes / 1000).toFixed(1).replace(".", ",")} Go`;
}
