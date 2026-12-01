import { offlineManager } from "@rnmapbox/maps";

import { setOfflineMapState } from "./offline-map-state";
import {
    describePackCounts,
    getOfflineBounds,
    getOfflinePackName,
    getPacksToDelete,
    OFFLINE_MAX_ZOOM,
    OFFLINE_MIN_ZOOM,
    type OfflineTrailMap,
    type PackCounts,
} from "./offline-trail-plan";
import {
    ensureMapboxToken,
    getMapboxStyleURL,
    MAPBOX_DEM_URL,
} from "../style/mapbox-style";

type LngLat = [number, number];

/** What a download reports: a share done, or done, and its counts. */
interface PackProgress extends PackCounts {
    state: string;
    percentage: number | null;
}

// Pack being downloaded or checked, null when none: answers about an older
// one are ignored.
let currentName: string | null = null;
// Development log: when the current download started, and the last quarter
// logged.
let startedAt = 0;
let loggedQuarter = 0;

function onProgress(name: string) {
    return (_pack: unknown, progress: PackProgress) => {
        if (name !== currentName) return;
        if (progress.state === "complete") {
            if (__DEV__) {
                const summary = describePackCounts(
                    progress,
                    Date.now() - startedAt,
                );
                console.log(`[offline map] ${name} ready: ${summary}`);
            }
            setOfflineMapState({ status: "ready" });
        } else {
            const quarter = Math.floor((progress.percentage ?? 0) / 25);
            if (__DEV__ && quarter > loggedQuarter && quarter < 4) {
                loggedQuarter = quarter;
                const summary = describePackCounts(
                    progress,
                    Date.now() - startedAt,
                );
                console.log(
                    `[offline map] ${name} ${quarter * 25} %: ${summary}`,
                );
            }
            setOfflineMapState({
                status: "downloading",
                percentage: progress.percentage ?? 0,
            });
        }
    };
}

function onError(name: string) {
    return (_pack: unknown, error: { message: string }) => {
        if (name !== currentName) return;
        if (__DEV__) {
            console.log(`[offline map] ${name} failed: ${error.message}`);
        }
        setOfflineMapState({ status: "failed" });
    };
}

/** Packs to delete, from the metadata the trail maps were saved with. */
async function deleteOldPacks(keep: string) {
    const packs = await offlineManager.getPacks();
    const saved = packs.map((pack) => {
        const metadata: unknown = pack.metadata;
        const savedAt =
            typeof metadata === "object" &&
            metadata !== null &&
            "savedAt" in metadata &&
            typeof metadata.savedAt === "number"
                ? metadata.savedAt
                : 0;
        return { name: String(pack.name), savedAt };
    });
    for (const name of getPacksToDelete(saved, keep)) {
        if (__DEV__)
            console.log(
                `[offline map] ${name} deleted (older version or past the limit)`,
            );
        await offlineManager.deletePack(name);
    }
}

async function download(name: string, map: OfflineTrailMap, route: LngLat[]) {
    ensureMapboxToken();
    const existing = await offlineManager.getPack(name);
    if (name !== currentName) return;
    if (existing) {
        const status = await existing.status();
        if (name !== currentName) return;
        if (String(status.state) === "complete") {
            if (__DEV__) {
                const summary = describePackCounts(status, null);
                console.log(`[offline map] ${name} already saved: ${summary}`);
            }
            setOfflineMapState({ status: "ready" });
            return;
        }
        // Started before (another trail picked, app closed): carry on.
        if (__DEV__) console.log(`[offline map] ${name} resumed`);
        await offlineManager.subscribe(name, onProgress(name), onError(name));
        await existing.resume();
    } else {
        if (__DEV__) console.log(`[offline map] ${name} downloading`);
        await offlineManager.createPack(
            {
                name,
                styleURL: getMapboxStyleURL(map.mode),
                bounds: getOfflineBounds(route),
                minZoom: OFFLINE_MIN_ZOOM,
                maxZoom: OFFLINE_MAX_ZOOM,
                // The elevation tiles too, for the 3D relief.
                tilesets: map.terrain ? [MAPBOX_DEM_URL] : [],
                metadata: { trailId: map.trailId, savedAt: Date.now() },
            },
            onProgress(name),
            onError(name),
        );
    }
    await deleteOldPacks(name);
}

/**
 * Downloads the map along a trail (`route`), in the base map shown and with
 * the 3D relief if shown, for the hike to go on without network. Kept on
 * the device for next time; a map already there is only checked. The
 * progress goes to the offline map state.
 */
export function downloadTrailMap(map: OfflineTrailMap, route: LngLat[]) {
    const name = getOfflinePackName(map);
    if (name === currentName) return;
    stopTrailMapDownload();
    currentName = name;
    startedAt = Date.now();
    loggedQuarter = 0;
    setOfflineMapState({ status: "downloading", percentage: 0 });
    download(name, map, route).catch((error: unknown) => {
        if (name !== currentName) return;
        if (__DEV__) {
            console.log(`[offline map] ${name} failed: ${String(error)}`);
        }
        setOfflineMapState({ status: "failed" });
    });
}

/**
 * Stops the current download, if any (the trail was let go, or another
 * base map is shown): what came down stays for next time.
 */
export function stopTrailMapDownload() {
    const name = currentName;
    currentName = null;
    setOfflineMapState({ status: "idle" });
    if (!name) return;
    offlineManager.unsubscribe(name);
    void offlineManager
        .getPack(name)
        .then((pack) => pack?.pause())
        // Already complete or stopped.
        .catch(() => undefined);
}
