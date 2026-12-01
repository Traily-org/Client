import { offlineManager } from "@rnmapbox/maps";

import { setOfflineMapState } from "./offline-map-state";
import {
    getOfflineBounds,
    getOfflinePackName,
    getPacksToDelete,
    OFFLINE_MAX_ZOOM,
    OFFLINE_MIN_ZOOM,
    type OfflineTrailMap,
} from "./offline-trail-plan";
import {
    ensureMapboxToken,
    getMapboxStyleURL,
    MAPBOX_DEM_URL,
} from "../style/mapbox-style";

type LngLat = [number, number];

/** What a download reports: a share done, or done. */
interface PackProgress {
    state: string;
    percentage: number | null;
}

// Pack being downloaded or checked, null when none: answers about an older
// one are ignored.
let currentName: string | null = null;

function onProgress(name: string) {
    return (_pack: unknown, progress: PackProgress) => {
        if (name !== currentName) return;
        if (progress.state === "complete") {
            if (__DEV__) console.log("[offline map] trail map ready");
            setOfflineMapState({ status: "ready" });
        } else {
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
        if (__DEV__) console.log(`[offline map] failed: ${error.message}`);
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
            setOfflineMapState({ status: "ready" });
            return;
        }
        // Started before (another trail picked, app closed): carry on.
        await offlineManager.subscribe(name, onProgress(name), onError(name));
        await existing.resume();
    } else {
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
    setOfflineMapState({ status: "downloading", percentage: 0 });
    download(name, map, route).catch((error: unknown) => {
        if (name !== currentName) return;
        if (__DEV__) console.log(`[offline map] failed: ${String(error)}`);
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
