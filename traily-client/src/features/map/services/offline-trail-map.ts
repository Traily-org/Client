import { offlineManager } from "@rnmapbox/maps";

import {
    type OfflineMapNetwork,
    setOfflineMapState,
} from "./offline-map-state";
import {
    describePackCounts,
    getOfflineBounds,
    getOfflinePacks,
    getOverallPercentage,
    getPacksToDelete,
    type OfflinePackPlan,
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

/**
 * Whether the network allows downloading now (Wi-Fi, or any network, as
 * the settings want), and what to wait for when it doesn't.
 */
export interface OfflineDownloadNetwork {
    canDownload: boolean;
    /** What to wait for when it can't. */
    waitingFor: OfflineMapNetwork;
}

// The current request: answers about an older one are ignored.
let currentKey: string | null = null;
let currentJob = 0;
// Pack downloading now, and how to end the wait on it once stopped.
let activePack: string | null = null;
let cancelActive: (() => void) | null = null;

/**
 * Downloads one pack (or resumes it) and resolves once it's complete:
 * true, or false when the request was stopped meanwhile.
 */
function downloadPack(
    job: number,
    plan: OfflinePackPlan,
    route: LngLat[],
    trailId: string,
    existing: boolean,
    onShare: (percentage: number) => void,
): Promise<boolean> {
    const { name } = plan;
    const startedAt = Date.now();
    let loggedQuarter = 0;
    return new Promise<boolean>((resolve, reject) => {
        activePack = name;
        cancelActive = () => resolve(false);
        const onProgress = (_pack: unknown, progress: PackProgress) => {
            if (job !== currentJob) return;
            if (progress.state === "complete") {
                if (__DEV__) {
                    const summary = describePackCounts(
                        progress,
                        Date.now() - startedAt,
                    );
                    console.log(`[offline map] ${name} ready: ${summary}`);
                }
                resolve(true);
                return;
            }
            const percentage = progress.percentage ?? 0;
            const quarter = Math.floor(percentage / 25);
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
            onShare(percentage);
        };
        const onError = (_pack: unknown, error: { message: string }) => {
            if (job !== currentJob) return;
            reject(new Error(`${name}: ${error.message}`));
        };
        const started = existing
            ? offlineManager
                  .subscribe(name, onProgress, onError)
                  .then(() => offlineManager.getPack(name))
                  .then((pack) => pack?.resume())
            : offlineManager.createPack(
                  {
                      name,
                      styleURL: getMapboxStyleURL(plan.mode),
                      bounds: getOfflineBounds(route),
                      minZoom: plan.minZoom,
                      maxZoom: plan.maxZoom,
                      tilesets: plan.elevation ? [MAPBOX_DEM_URL] : [],
                      metadata: { trailId, savedAt: Date.now() },
                  },
                  onProgress,
                  onError,
              );
        if (__DEV__) {
            console.log(
                `[offline map] ${name} ${existing ? "resumed" : "downloading"}`,
            );
        }
        started.catch(reject);
    });
}

/** Deletes the packs of older versions, and the oldest past the limit. */
async function deleteOldPacks(keep: string[]) {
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
        if (__DEV__) console.log(`[offline map] ${name} deleted`);
        await offlineManager.deletePack(name);
    }
}

/**
 * Downloads the packs in turn, those already complete only checked. Stops
 * at the first one to download while the network isn't allowed.
 */
async function savePacks(
    job: number,
    plans: OfflinePackPlan[],
    route: LngLat[],
    trailId: string,
    network: OfflineDownloadNetwork,
    requested: boolean,
) {
    ensureMapboxToken();
    for (const [index, plan] of plans.entries()) {
        const pack = await offlineManager.getPack(plan.name);
        if (job !== currentJob) return;
        if (pack) {
            const status = await pack.status();
            if (job !== currentJob) return;
            if (String(status.state) === "complete") {
                if (__DEV__) {
                    const summary = describePackCounts(status, null);
                    console.log(
                        `[offline map] ${plan.name} already saved: ${summary}`,
                    );
                }
                continue;
            }
        } else if (!requested) {
            // Neither saved nor started: the walker chooses.
            setOfflineMapState({ status: "absent" });
            return;
        }
        if (!network.canDownload) {
            setOfflineMapState({
                status: "waiting",
                network: network.waitingFor,
            });
            return;
        }
        const onShare = (percentage: number) =>
            setOfflineMapState({
                status: "downloading",
                percentage: getOverallPercentage(
                    index,
                    plans.length,
                    percentage,
                ),
            });
        onShare(0);
        const done = await downloadPack(
            job,
            plan,
            route,
            trailId,
            pack !== undefined,
            onShare,
        );
        activePack = null;
        cancelActive = null;
        if (!done || job !== currentJob) return;
    }
    setOfflineMapState({ status: "ready" });
    await deleteOldPacks(plans.map(({ name }) => name));
}

/**
 * Finds the map along a trail (`route`) on the device, in the base map and
 * with the 3D relief of `map`, for the hike to go on without network.
 * Once `requested` (or started before), the packs not saved yet are
 * downloaded when `network` allows, waited for otherwise. The progress
 * goes to the offline map state.
 */
export function downloadTrailMap(
    map: OfflineTrailMap,
    route: LngLat[],
    network: OfflineDownloadNetwork,
    requested: boolean,
) {
    const plans = getOfflinePacks(map);
    const key =
        plans.map(({ name }) => name).join("+") +
        (network.canDownload ? "" : `?${network.waitingFor}`) +
        (requested ? "!" : "");
    if (key === currentKey) return;
    stopTrailMapDownload();
    currentKey = key;
    const job = ++currentJob;
    savePacks(job, plans, route, map.trailId, network, requested).catch(
        (error: unknown) => {
            if (job !== currentJob) return;
            if (__DEV__) console.log(`[offline map] failed: ${String(error)}`);
            setOfflineMapState({ status: "failed" });
        },
    );
}

/**
 * Stops the current download, if any (the trail was let go, another base
 * map is shown, the network changed): what came down stays for next time.
 */
export function stopTrailMapDownload() {
    currentKey = null;
    currentJob++;
    setOfflineMapState({ status: "idle" });
    const name = activePack;
    activePack = null;
    cancelActive?.();
    cancelActive = null;
    if (!name) return;
    offlineManager.unsubscribe(name);
    void offlineManager
        .getPack(name)
        .then((pack) => pack?.pause())
        // Already complete or stopped.
        .catch(() => undefined);
}
