import type { SqlDatabase } from "@/lib/db";
import { createTestDatabase } from "@/lib/db/testing/node-database";

import type { HikeSession, LngLat, LocationFix } from "../types";
import { createHikeStorage, type HikeStorage } from "./hike-storage";
import { NO_TRACKING } from "./hike-tracking";

const MINUTE = 60_000;
const TRAIL = {
    id: "semnoz",
    name: "Tour du Semnoz",
    distanceKm: 2,
    elevationGainM: 620,
};
const A: LngLat = [6.1, 45.8];
const B: LngLat = [6.1001, 45.8001];
const C: LngLat = [6.1002, 45.8002];

function hike(
    track: LngLat[] = [],
    changes: Partial<HikeSession> = {},
): HikeSession {
    return {
        trail: TRAIL,
        status: "running",
        elapsedBeforeMs: 0,
        runningSince: 0,
        tracking: {
            ...NO_TRACKING,
            track,
            trackTimes: track.map((_point, i) => 1_000 * (i + 1)),
            distanceM: 12.5,
            progressM: 10,
            lastFix:
                track.length > 0
                    ? {
                          lngLat: track[track.length - 1],
                          accuracyM: 5,
                          timestamp: 1_000 * track.length,
                      }
                    : null,
        },
        remindersMuted: false,
        ...changes,
    };
}

describe("hike storage", () => {
    let db: SqlDatabase;
    let storage: HikeStorage;

    beforeEach(async () => {
        jest.useFakeTimers({ now: 10 * MINUTE });
        db = await createTestDatabase();
        storage = createHikeStorage(db);
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    it("has no hike at first", async () => {
        expect(await storage.load("user-a")).toBeNull();
    });

    it("gives a picked trail back", async () => {
        const picked = hike([], { status: "idle", runningSince: null });
        await storage.save("user-a", picked, 0);

        expect(await storage.load("user-a")).toEqual(picked);
    });

    it("gives a running hike back paused, at the time it was saved", async () => {
        const running = hike([A, B], { elapsedBeforeMs: 5 * MINUTE });
        await storage.save("user-a", running, 0);
        jest.setSystemTime(180 * MINUTE);

        expect(await storage.load("user-a")).toEqual({
            ...running,
            status: "paused",
            runningSince: null,
            elapsedBeforeMs: 15 * MINUTE,
        });
    });

    it("keeps a paused hike as it was", async () => {
        const paused = hike([A], {
            status: "paused",
            elapsedBeforeMs: 3 * MINUTE,
            runningSince: null,
        });
        await storage.save("user-a", paused, 0);
        jest.setSystemTime(180 * MINUTE);

        expect(await storage.load("user-a")).toEqual(paused);
    });

    it("only adds the new points", async () => {
        await storage.save("user-a", hike([A, B]), 0);
        await db.run("UPDATE hike_points SET recorded_at = 1");
        await storage.save("user-a", hike([A, B, C]), 2);

        expect((await storage.load("user-a"))?.tracking.track).toEqual([
            A,
            B,
            C,
        ]);
        expect(
            await db.all("SELECT recorded_at FROM hike_points ORDER BY seq"),
        ).toEqual([
            { recorded_at: 1 },
            { recorded_at: 1 },
            { recorded_at: 3_000 },
        ]);
    });

    it("keeps when each point was recorded", async () => {
        await storage.save("user-a", hike([A, B, C]), 0);

        expect(
            await db.all("SELECT recorded_at FROM hike_points ORDER BY seq"),
        ).toEqual([
            { recorded_at: 1_000 },
            { recorded_at: 2_000 },
            { recorded_at: 3_000 },
        ]);
        expect((await storage.load("user-a"))?.tracking.trackTimes).toEqual([
            1_000, 2_000, 3_000,
        ]);
    });

    it("writes the track again from the given point", async () => {
        await storage.save("user-a", hike([A, B, C]), 0);
        await storage.save("user-a", hike([C]), 0);

        expect((await storage.load("user-a"))?.tracking.track).toEqual([C]);
    });

    it("keeps one hike per account", async () => {
        await storage.save("user-a", hike([A]), 0);
        await storage.save("user-b", hike([B]), 0);
        await storage.clear("user-b");

        expect(await storage.load("user-b")).toBeNull();
        expect((await storage.load("user-a"))?.tracking.track).toEqual([A]);
    });

    it("leaves nothing behind once cleared", async () => {
        await storage.save("user-a", hike([A]), 0);
        await storage.clear("user-a");

        expect(await db.all("SELECT * FROM hike_points")).toEqual([]);
        expect(await storage.load("user-a")).toBeNull();
    });

    it("keeps the fields added to the session later on", async () => {
        await storage.save(
            "user-a",
            { ...hike(), sessionId: "x" } as HikeSession,
            0,
        );

        expect(await storage.load("user-a")).toMatchObject({ sessionId: "x" });
    });

    it.each([
        "{",
        "null",
        "[]",
        '{"status":"flying"}',
        '{"status":"paused","trail":null}',
        '{"status":"paused","trail":{"id":"a"},"elapsedBeforeMs":0,"runningSince":null,"tracking":{}}',
        '{"status":"paused","trail":{"id":"a","name":"A","distanceKm":1,"elevationGainM":1},"elapsedBeforeMs":"0","runningSince":null,"tracking":{}}',
    ])("ignores a hike it can't read: %s", async (state) => {
        await storage.save("user-a", hike([A]), 0);
        await db.run("UPDATE hike SET state = ?", [state]);

        expect(await storage.load("user-a")).toBeNull();
    });

    it("drops the tracking fields it can't use", async () => {
        await storage.save("user-a", hike([A]), 0);
        await db.run("UPDATE hike SET state = ?", [
            JSON.stringify({
                ...hike([A], { status: "paused", runningSince: null }),
                tracking: {
                    lastFix: { coords: { latitude: 45 }, timestamp: 1 },
                    position: { lng: 6, lat: 45 },
                    rejoinPoint: [6.1],
                    offTrailSince: "now",
                    offTrail: "yes",
                    distanceM: null,
                    progressM: "10",
                    heading: 90,
                    segmentStarts: [1, "2"],
                    altitudeM: "high",
                    speedMps: null,
                },
            }),
        ]);
        const loaded = await storage.load("user-a");

        expect(loaded?.tracking).toEqual({
            ...NO_TRACKING,
            heading: 90,
            track: [A],
            trackTimes: [1_000],
        });
    });

    it("gives every tracking field back", async () => {
        const paused = hike([A, B], { status: "paused", runningSince: null });
        paused.tracking = {
            ...paused.tracking,
            routeLengthM: 2_000,
            offTrail: true,
            distanceToRouteM: 35,
            rejoinPoint: C,
            offTrailSince: 900,
            segmentStarts: [1],
            altitudeM: 1240,
            speedMps: 1.1,
            streak: 2,
            position: B,
            heading: 45,
        };
        await storage.save("user-a", paused, 0);

        expect(await storage.load("user-a")).toEqual(paused);
    });

    it("fills in what an older version didn't save", async () => {
        await storage.save("user-a", hike([A]), 0);
        await db.run("UPDATE hike SET state = ?", [
            JSON.stringify({
                status: "paused",
                trail: TRAIL,
                elapsedBeforeMs: MINUTE,
                runningSince: null,
                tracking: { distanceM: 5 },
            }),
        ]);

        expect(await storage.load("user-a")).toEqual({
            trail: TRAIL,
            status: "paused",
            elapsedBeforeMs: MINUTE,
            runningSince: null,
            tracking: {
                ...NO_TRACKING,
                distanceM: 5,
                track: [A],
                trackTimes: [1_000],
            },
            remindersMuted: false,
        });
    });
});

describe("hike storage in background", () => {
    let db: SqlDatabase;
    let storage: HikeStorage;

    beforeEach(async () => {
        jest.useFakeTimers({ now: 10 * MINUTE });
        db = await createTestDatabase();
        storage = createHikeStorage(db);
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    const fixAt = (timestamp: number): LocationFix => ({
        lngLat: C,
        accuracyM: 6,
        timestamp,
        altitudeM: 900.5,
        speedMps: null,
    });

    it("gives back the fixes received meanwhile, in order", async () => {
        await storage.save("user-a", hike([A]), 0);
        expect(await storage.appendFixes([fixAt(5_000.5), fixAt(6_000)])).toBe(
            true,
        );
        expect(await storage.loadFixes("user-a")).toEqual([
            fixAt(5_000.5),
            fixAt(6_000),
        ]);
        expect(await storage.loadFixes("user-b")).toEqual([]);
    });

    it("keeps no fix without a hike running", async () => {
        expect(await storage.appendFixes([fixAt(1)])).toBe(false);
        await storage.save(
            "user-a",
            hike([A], { status: "paused", runningSince: null }),
            0,
        );
        expect(await storage.appendFixes([fixAt(1)])).toBe(false);
        expect(await storage.loadFixes("user-a")).toEqual([]);
    });

    it("goes on running when it was recorded until now", async () => {
        const running = hike([A]);
        await storage.save("user-a", running, 0);
        jest.setSystemTime(60 * MINUTE);
        await storage.appendFixes([fixAt(60 * MINUTE)]);
        jest.setSystemTime(61 * MINUTE);

        expect(await storage.load("user-a")).toEqual(running);
    });

    it("comes back paused at the last fix when the recording stopped", async () => {
        await storage.save("user-a", hike([A]), 0);
        jest.setSystemTime(60 * MINUTE);
        await storage.appendFixes([fixAt(60 * MINUTE)]);
        jest.setSystemTime(180 * MINUTE);

        const loaded = await storage.load("user-a");
        expect(loaded).toMatchObject({
            status: "paused",
            elapsedBeforeMs: 60 * MINUTE,
        });
        // Written so: a GPS still on adds nothing to a paused hike.
        expect(await storage.appendFixes([fixAt(181 * MINUTE)])).toBe(false);
        // The same after another launch.
        jest.setSystemTime(300 * MINUTE);
        expect(await storage.load("user-a")).toEqual(loaded);
    });

    it("drops the fixes the saved hike already counts", async () => {
        await storage.save("user-a", hike([A]), 0);
        await storage.appendFixes([fixAt(1_500), fixAt(9_000)]);
        // Its last fix is at 2 s.
        await storage.save("user-a", hike([A, B]), 1);
        expect(await storage.loadFixes("user-a")).toEqual([fixAt(9_000)]);

        await storage.save(
            "user-a",
            hike([A, B], { status: "paused", runningSince: null }),
            2,
        );
        expect(await storage.loadFixes("user-a")).toEqual([]);
    });

    it("forgets the fixes with the hike", async () => {
        await storage.save("user-a", hike([A]), 0);
        await storage.appendFixes([fixAt(5_000)]);
        await storage.clear("user-a");
        expect(await db.all("SELECT * FROM hike_fixes")).toEqual([]);
    });
});
