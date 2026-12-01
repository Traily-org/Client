import * as Mapbox from "@rnmapbox/maps";

import { getOfflineMapState } from "./offline-map-state";
import { getOfflineMapsVersion } from "./offline-offer";
import {
    cleanUpOfflineMaps,
    deleteAllTrailMaps,
    downloadTrailMap,
    getOfflineStorage,
    stopTrailMapDownload,
} from "./offline-trail-map";
import { getTrailMapUsage } from "./offline-usage";

interface MockPack {
    status: jest.Mock;
    resume: jest.Mock;
    pause: jest.Mock;
}
interface MapboxMock {
    mock: {
        packs: Map<string, MockPack>;
        addPack: (name: string, metadata?: Record<string, unknown>) => MockPack;
    };
    offlineManager: {
        createPack: jest.Mock;
        deletePack: jest.Mock;
        subscribe: jest.Mock;
        unsubscribe: jest.Mock;
    };
}
// The manual mock in __mocks__/ adds `mock` to the package (see there).
const mapbox = Mapbox as unknown as MapboxMock;

const ROUTE: [number, number][] = [
    [6.1, 45.8],
    [6.2, 45.9],
];
const WIFI = { canDownload: true, waitingFor: "wifi" as const };
const NO_WIFI = { canDownload: false, waitingFor: "wifi" as const };

/** Lets the download's awaits run. */
async function settle() {
    for (let i = 0; i < 10; i++) await Promise.resolve();
}

/** The progress listener the last pack was created with. */
function lastProgressListener() {
    const calls = mapbox.offlineManager.createPack.mock.calls;
    return calls[calls.length - 1][1] as (
        pack: unknown,
        progress: { state: string; percentage: number | null },
    ) => void;
}

describe("offline trail map", () => {
    beforeEach(() => {
        jest.spyOn(console, "log").mockImplementation(() => {});
        mapbox.mock.packs.clear();
    });
    afterEach(() => {
        stopTrailMapDownload();
        jest.clearAllMocks();
        jest.restoreAllMocks();
    });

    it("tells a map that isn't saved nor asked for, without downloading", async () => {
        downloadTrailMap(
            { trailId: "semnoz", mode: "topo", terrain: false },
            ROUTE,
            WIFI,
            false,
        );
        await settle();
        expect(getOfflineMapState()).toEqual({ status: "absent" });
        expect(mapbox.offlineManager.createPack).not.toHaveBeenCalled();
    });

    it("downloads the base map, then the relief, once asked", async () => {
        downloadTrailMap(
            { trailId: "semnoz", mode: "satellite", terrain: true },
            ROUTE,
            WIFI,
            true,
        );
        await settle();
        expect(mapbox.offlineManager.createPack).toHaveBeenCalledWith(
            expect.objectContaining({
                name: "trail-v4-semnoz-satellite",
                styleURL: "mapbox://styles/mapbox/satellite-streets-v12",
                minZoom: 10,
                maxZoom: 15,
                tilesets: [],
            }),
            expect.any(Function),
            expect.any(Function),
        );

        lastProgressListener()(null, { state: "active", percentage: 60 });
        expect(getOfflineMapState()).toEqual({
            status: "downloading",
            percentage: 30,
        });
        lastProgressListener()(null, { state: "complete", percentage: 100 });
        await settle();

        // The relief, over the relief map's light tiles.
        expect(mapbox.offlineManager.createPack).toHaveBeenLastCalledWith(
            expect.objectContaining({
                name: "trail-v4-semnoz-relief",
                styleURL: "mapbox://styles/mapbox/outdoors-v12",
                maxZoom: 12,
                tilesets: ["mapbox://mapbox.mapbox-terrain-dem-v1"],
            }),
            expect.any(Function),
            expect.any(Function),
        );
        lastProgressListener()(null, { state: "complete", percentage: 100 });
        await settle();

        expect(getOfflineMapState()).toEqual({ status: "ready" });
        expect(getTrailMapUsage().semnoz).toEqual(expect.any(Number));
    });

    it("only checks a map already saved", async () => {
        mapbox.mock.addPack("trail-v4-semnoz-topo", { trailId: "semnoz" });
        downloadTrailMap(
            { trailId: "semnoz", mode: "topo", terrain: false },
            ROUTE,
            NO_WIFI,
            false,
        );
        await settle();
        expect(getOfflineMapState()).toEqual({ status: "ready" });
        expect(mapbox.offlineManager.createPack).not.toHaveBeenCalled();
    });

    it("waits for Wi-Fi, then carries on a started map", async () => {
        const pack = mapbox.mock.addPack("trail-v4-semnoz-topo");
        pack.status.mockResolvedValue({ state: "active" });
        const map = {
            trailId: "semnoz",
            mode: "topo",
            terrain: false,
        } as const;

        downloadTrailMap(map, ROUTE, NO_WIFI, true);
        await settle();
        expect(getOfflineMapState()).toEqual({
            status: "waiting",
            network: "wifi",
        });

        downloadTrailMap(map, ROUTE, WIFI, true);
        await settle();
        expect(mapbox.offlineManager.subscribe).toHaveBeenCalledWith(
            "trail-v4-semnoz-topo",
            expect.any(Function),
            expect.any(Function),
        );
        expect(pack.resume).toHaveBeenCalled();
    });

    it("tells a failed download", async () => {
        downloadTrailMap(
            { trailId: "semnoz", mode: "topo", terrain: false },
            ROUTE,
            WIFI,
            true,
        );
        await settle();
        const onError = mapbox.offlineManager.createPack.mock.calls[0][2] as (
            pack: unknown,
            error: { message: string },
        ) => void;
        onError(null, { message: "HTTP 429" });
        await settle();
        expect(getOfflineMapState()).toEqual({ status: "failed" });
    });

    it("pauses the download when the trail is let go", async () => {
        downloadTrailMap(
            { trailId: "semnoz", mode: "topo", terrain: false },
            ROUTE,
            WIFI,
            true,
        );
        await settle();
        stopTrailMapDownload();
        await settle();
        expect(getOfflineMapState()).toEqual({ status: "idle" });
        expect(mapbox.offlineManager.unsubscribe).toHaveBeenCalledWith(
            "trail-v4-semnoz-topo",
        );
    });

    it("counts the trails saved, deletes them all, and the old ones on launch", async () => {
        mapbox.mock.addPack("trail-v4-semnoz-topo", { trailId: "semnoz" });
        mapbox.mock.addPack("trail-v4-semnoz-relief", { trailId: "semnoz" });
        mapbox.mock.addPack("trail-v2-old-topo-3d");
        expect(await getOfflineStorage()).toMatchObject({ trails: 2 });

        cleanUpOfflineMaps();
        await settle();
        expect(mapbox.offlineManager.deletePack).toHaveBeenCalledWith(
            "trail-v2-old-topo-3d",
        );

        const version = getOfflineMapsVersion();
        await deleteAllTrailMaps();
        expect(mapbox.mock.packs.size).toBe(0);
        expect(getOfflineMapsVersion()).toBe(version + 1);
    });
});
