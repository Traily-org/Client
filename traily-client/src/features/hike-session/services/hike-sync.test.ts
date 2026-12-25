import { apiClient } from "@/lib/api";
import { ApiError } from "@/lib/api/client";
import { createMemorySyncStore } from "@/lib/sync/memory-sync-store";
import { createSyncEngine } from "@/lib/sync/sync-engine";

import {
    discardHike,
    endHike,
    getHikeSession,
    pauseHike,
    restoreHike,
    selectHikeTrail,
    startHike,
} from "./hike-session";
import { summarizeHike } from "./hike-summary";
import {
    queueFinishedHike,
    queueHikeDeletion,
    registerHikeHandlers,
    startActionId,
    watchHikeStarts,
} from "./hike-sync";

jest.mock("@/lib/api", () => ({ apiClient: { request: jest.fn() } }));

const TRAIL = {
    id: "20000000-0000-4000-8000-000000000001",
    name: "Tour du Semnoz",
    distanceKm: 2,
    elevationGainM: 620,
};
const REVIEW = { note: "", visibility: "private" } as const;
const OFFLINE = new ApiError(0, "network_error", "offline");

describe("hikes through the sync queue", () => {
    let store: ReturnType<typeof createMemorySyncStore>;
    let engine: ReturnType<typeof createSyncEngine>;
    let stop = () => {};
    /** Hikes of the server: true once finished. */
    let hikes: Map<string, boolean>;
    let calls: string[];
    /** Fails the next requests, in order. */
    let failures: Error[];

    const settle = () => jest.advanceTimersByTimeAsync(0);
    const waiting = async () =>
        (await store.list("user-a")).map((action) => action.id);

    beforeEach(() => {
        jest.useFakeTimers({ now: Date.parse("2026-12-20T09:00:00Z") });
        discardHike();
        hikes = new Map();
        calls = [];
        failures = [];
        // As the backend does (TRA-93).
        jest.mocked(apiClient.request).mockImplementation(
            async (path, { method, body } = {}) => {
                const failure = failures.shift();
                if (failure) throw failure;
                const id = path.replace("/trail-sessions/", "");
                calls.push(method ?? "GET");
                if (method === "DELETE") {
                    if (!hikes.delete(id)) {
                        throw new ApiError(404, "NOT_FOUND", "not found");
                    }
                } else {
                    // A finished hike stays so, whatever comes after.
                    const over = Object.keys(body ?? {}).includes("ended_at");
                    hikes.set(id, over || hikes.get(id) === true);
                }
                return undefined as never;
            },
        );
        store = createMemorySyncStore();
        engine = createSyncEngine({
            store,
            getUserId: () => "user-a",
            random: () => 1,
        });
        registerHikeHandlers(engine);
        stop = watchHikeStarts(engine);
    });
    afterEach(() => {
        stop();
        jest.useRealTimers();
    });

    function hikeAndEnd() {
        selectHikeTrail(TRAIL);
        startHike();
        const id = getHikeSession().id!;
        endHike(Date.now() + 60_000);
        return { id, summary: summarizeHike(getHikeSession())! };
    }

    it("creates the hike as it starts, once", async () => {
        selectHikeTrail(TRAIL);
        await settle();
        expect(calls).toEqual([]);

        startHike();
        await settle();
        pauseHike();
        await settle();
        expect(apiClient.request).toHaveBeenCalledTimes(1);
        expect(apiClient.request).toHaveBeenCalledWith(
            `/trail-sessions/${getHikeSession().id}`,
            {
                method: "PUT",
                body: {
                    trail_id: TRAIL.id,
                    started_at: "2026-12-20T09:00:00.000Z",
                },
            },
        );
    });

    it("completes the same hike once saved", async () => {
        const { id, summary } = hikeAndEnd();
        await queueFinishedHike(summary, REVIEW, engine);
        await settle();

        expect(hikes).toEqual(new Map([[id, true]]));
        expect(await waiting()).toEqual([]);
    });

    it("sends everything again after a network cut", async () => {
        failures = [OFFLINE, OFFLINE, OFFLINE];
        const { id, summary } = hikeAndEnd();
        await queueFinishedHike(summary, REVIEW, engine);
        await settle();
        expect(await waiting()).toHaveLength(2);

        await jest.advanceTimersByTimeAsync(10 * 60_000);
        expect(hikes).toEqual(new Map([[id, true]]));
        expect(await waiting()).toEqual([]);
    });

    it("sends the end even if the start was refused", async () => {
        failures = [new ApiError(400, "VALIDATION_ERROR", "refused")];
        const { id, summary } = hikeAndEnd();
        await settle();
        await queueFinishedHike(summary, REVIEW, engine);
        await settle();

        expect(hikes.get(id)).toBe(true);
    });

    it("deletes a hike after its start, so that it doesn't come back", async () => {
        failures = [OFFLINE];
        const { id } = hikeAndEnd();
        await settle();
        await queueHikeDeletion(id, engine);
        await settle();
        expect(await waiting()).toEqual([startActionId(id), `${id}:delete`]);

        await jest.advanceTimersByTimeAsync(10 * 60_000);
        expect(calls).toEqual(["PUT", "DELETE"]);
        expect(hikes.size).toBe(0);
        expect(await waiting()).toEqual([]);
    });

    it("takes a hike the server doesn't have as deleted", async () => {
        await queueHikeDeletion("never-sent", engine);
        await settle();
        expect(await waiting()).toEqual([]);
    });

    it("queues a hike brought back at launch, unless it is over", async () => {
        stop();
        selectHikeTrail(TRAIL);
        startHike();
        pauseHike();
        const paused = getHikeSession();
        discardHike();
        const enqueue = jest.fn(async () => true);
        stop = watchHikeStarts({ enqueue });

        restoreHike({ ...paused, status: "ended", endedAt: Date.now() });
        expect(enqueue).not.toHaveBeenCalled();
        restoreHike(paused);
        expect(enqueue).toHaveBeenCalledTimes(1);
    });
});
