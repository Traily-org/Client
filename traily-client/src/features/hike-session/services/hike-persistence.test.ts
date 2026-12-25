import { createTestDatabase } from "@/lib/db/testing/node-database";

import type { HikeSession, LngLat, LocationFix } from "../types";
import {
    type HikePersistence,
    type HikeTrails,
    SAVE_INTERVAL_MS,
    startHikePersistence,
} from "./hike-persistence";
import {
    endHike,
    getHikeSession,
    pauseHike,
    recordFix,
    selectHikeTrail,
    startHike,
} from "./hike-session";
import { createHikeStorage, type HikeStorage } from "./hike-storage";

const TRAIL = {
    id: "semnoz",
    name: "Tour du Semnoz",
    distanceKm: 2,
    elevationGainM: 620,
};
// Heading north, about 1.1 km.
const ROUTE: LngLat[] = [
    [6.1, 45.8],
    [6.1, 45.81],
];

const TRAILS: HikeTrails = {
    loaded: Promise.resolve(),
    routeOf: (id) => (id === TRAIL.id ? ROUTE : undefined),
};

function fixAt(meters: number): LocationFix {
    return {
        lngLat: [6.1, 45.8 + meters / 111_195],
        accuracyM: 5,
        timestamp: Date.now(),
    };
}

/** A fix `meters` along the route. */
function walkTo(meters: number) {
    recordFix(fixAt(meters), ROUTE);
}

describe("hike persistence", () => {
    let storage: jest.Mocked<HikeStorage>;
    let started: HikePersistence[];

    async function start(userId = "user-a") {
        const persistence = startHikePersistence(
            userId,
            TRAILS,
            async () => storage,
        );
        started.push(persistence);
        await persistence.ready;
        return persistence;
    }

    /** Lets the writes in progress end. */
    const settle = () => jest.advanceTimersByTimeAsync(0);

    beforeEach(async () => {
        jest.useFakeTimers({ now: 1_000_000 });
        started = [];
        const real = createHikeStorage(await createTestDatabase());
        storage = {
            load: jest.fn(real.load),
            save: jest.fn(real.save),
            clear: jest.fn(real.clear),
            loadFixes: jest.fn(real.loadFixes),
            appendFixes: jest.fn(real.appendFixes),
        };
        endHike();
    });
    afterEach(async () => {
        for (const persistence of started) await persistence.stop();
        jest.useRealTimers();
    });

    /** Closes the app and opens it again: nothing left in memory. */
    async function restart(current: HikePersistence) {
        await current.stop();
        endHike();
        await start();
    }

    it("brings the hike back paused after a restart", async () => {
        const app = await start();
        selectHikeTrail(TRAIL);
        startHike();
        walkTo(0);
        await jest.advanceTimersByTimeAsync(60_000);
        walkTo(50);
        const { distanceM, track } = getHikeSession().tracking;
        await jest.advanceTimersByTimeAsync(0);
        await restart(app);

        expect(getHikeSession()).toMatchObject({
            trail: TRAIL,
            status: "paused",
            elapsedBeforeMs: 60_000,
            tracking: { distanceM, track },
        });
        expect(track).toHaveLength(2);
    });

    /** The app is killed; the phone still records, up to `meters`. */
    async function walkWithoutApp(app: HikePersistence, meters: number) {
        await settle();
        await app.stop();
        endHike();
        for (let done = 60; done <= meters; done += 60) {
            await jest.advanceTimersByTimeAsync(60_000);
            await storage.appendFixes([fixAt(done)]);
        }
    }

    it("takes in what was recorded while the app was killed", async () => {
        const app = await start();
        selectHikeTrail(TRAIL);
        startHike();
        walkTo(0);
        await walkWithoutApp(app, 300);
        await start();

        const session = getHikeSession();
        expect(session.status).toBe("running");
        expect(session.tracking.track).toHaveLength(6);
        expect(session.tracking.distanceM).toBeCloseTo(300, -1);
        expect(session.tracking.progressM).toBeCloseTo(300, -1);

        // Saved with the hike: counted once, even after another kill.
        await settle();
        expect(await storage.loadFixes("user-a")).toEqual([]);
        await walkWithoutApp(started[started.length - 1], 0);
        await start();
        expect(getHikeSession().tracking.track).toEqual(session.tracking.track);
    });

    it("takes them in when only the screens had gone", async () => {
        const app = await start();
        selectHikeTrail(TRAIL);
        startHike();
        walkTo(0);
        await settle();
        // Android: swiped away, the notification keeps the app's memory.
        await app.stop();
        await jest.advanceTimersByTimeAsync(60_000);
        await storage.appendFixes([fixAt(60)]);
        await start();

        expect(getHikeSession().status).toBe("running");
        expect(getHikeSession().tracking.track).toHaveLength(2);
    });

    it("pauses at the last fix when the recording had stopped", async () => {
        const app = await start();
        selectHikeTrail(TRAIL);
        startHike();
        walkTo(0);
        await walkWithoutApp(app, 300);
        await jest.advanceTimersByTimeAsync(60 * 60_000);
        await start();

        const session = getHikeSession();
        expect(session.status).toBe("paused");
        expect(session.elapsedBeforeMs).toBe(5 * 60_000);
        expect(session.tracking.track).toHaveLength(6);
    });

    it("brings the hike back without a route to match the fixes", async () => {
        const app = await start();
        selectHikeTrail({ ...TRAIL, id: "unknown" });
        startHike();
        walkTo(0);
        await walkWithoutApp(app, 120);
        await start();
        expect(getHikeSession().tracking.track).toHaveLength(1);
    });

    it("does not replace a trail picked meanwhile", async () => {
        const app = await start();
        selectHikeTrail(TRAIL);
        await settle();
        await app.stop();
        endHike();

        const persistence = startHikePersistence(
            "user-a",
            TRAILS,
            async () => storage,
        );
        started.push(persistence);
        selectHikeTrail({ ...TRAIL, id: "parmelan" });
        await persistence.ready;

        expect(getHikeSession().trail?.id).toBe("parmelan");
    });

    it.each([
        ["picked", () => {}],
        ["started", () => startHike()],
    ])(
        "brings a paused hike back over a trail %s meanwhile",
        async (_name, act) => {
            const app = await start();
            selectHikeTrail(TRAIL);
            startHike();
            walkTo(0);
            pauseHike();
            await settle();
            const { track } = getHikeSession().tracking;
            await app.stop();
            endHike();
            storage.save.mockClear();

            const persistence = startHikePersistence(
                "user-a",
                TRAILS,
                async () => storage,
            );
            started.push(persistence);
            selectHikeTrail({ ...TRAIL, id: "parmelan" });
            act();
            await persistence.ready;
            await settle();

            expect(getHikeSession()).toMatchObject({
                trail: TRAIL,
                status: "paused",
                tracking: { track },
            });
            expect(storage.save).not.toHaveBeenCalled();
            expect((await storage.load("user-a"))?.tracking.track).toEqual([
                ROUTE[0],
            ]);
        },
    );

    it("does not bring back a hike ended while the database opens", async () => {
        const first = await start();
        selectHikeTrail(TRAIL);
        startHike();
        await settle();
        await first.stop();
        // The same account signs in again, its hike still in memory.
        const second = startHikePersistence(
            "user-a",
            TRAILS,
            async () => storage,
        );
        started.push(second);
        endHike();
        await second.ready;
        await settle();

        expect(getHikeSession().trail).toBeNull();
        expect(await storage.load("user-a")).toBeNull();
    });

    it("saves each change, and only the new points", async () => {
        await start();
        expect(storage.save).not.toHaveBeenCalled();

        selectHikeTrail(TRAIL);
        await settle();
        startHike();
        await settle();
        walkTo(0);
        await settle();
        await jest.advanceTimersByTimeAsync(10_000);
        walkTo(10);
        await settle();
        pauseHike();
        await settle();

        const saves = storage.save.mock.calls.map(([, session, from]) => [
            session.status,
            session.tracking.track.length,
            from,
        ]);
        expect(saves).toEqual([
            ["idle", 0, 0],
            ["running", 0, 0],
            ["running", 1, 0],
            ["running", 2, 1],
            ["paused", 2, 2],
        ]);
    });

    it("keeps the time of a walker standing still", async () => {
        const app = await start();
        selectHikeTrail(TRAIL);
        startHike();
        walkTo(0);
        await settle();
        storage.save.mockClear();
        for (let second = 0; second < 65; second++) {
            await jest.advanceTimersByTimeAsync(1_000);
            walkTo(0);
        }
        await settle();
        expect(storage.save).toHaveBeenCalledTimes(2);

        await restart(app);
        expect(getHikeSession().elapsedBeforeMs).toBeGreaterThanOrEqual(
            65_000 - SAVE_INTERVAL_MS,
        );
    });

    it("saves a running hike at least every 30 s, however slow the writes", async () => {
        await start();
        const real = storage.save.getMockImplementation();
        storage.save.mockImplementation(async (...args) => {
            await new Promise((resolve) => setTimeout(resolve, 200));
            await real?.(...args);
        });
        selectHikeTrail(TRAIL);
        // Out of step with the launch.
        await jest.advanceTimersByTimeAsync(7_000);
        startHike();
        await settle();
        storage.save.mockClear();
        const times: number[] = [];
        for (let second = 1; second <= 120; second++) {
            await jest.advanceTimersByTimeAsync(1_000);
            if (storage.save.mock.calls.length > times.length) {
                times.push(second);
            }
        }

        expect(times).toEqual([30, 60, 90, 120]);
        // Lets the last write end.
        await jest.advanceTimersByTimeAsync(200);
    });

    it("keeps the time of a walker without a usable fix", async () => {
        const app = await start();
        selectHikeTrail(TRAIL);
        startHike();
        // In a hut: the fixes are too imprecise to count.
        await jest.advanceTimersByTimeAsync(30 * 60_000);
        await restart(app);

        expect(getHikeSession().elapsedBeforeMs).toBeGreaterThanOrEqual(
            30 * 60_000 - SAVE_INTERVAL_MS,
        );
    });

    it("writes nothing while no hike runs", async () => {
        await start();
        selectHikeTrail(TRAIL);
        await settle();
        storage.save.mockClear();
        await jest.advanceTimersByTimeAsync(30 * 60_000);

        expect(storage.save).not.toHaveBeenCalled();
    });

    it("forgets the hike once it ends", async () => {
        const app = await start();
        selectHikeTrail(TRAIL);
        startHike();
        await settle();
        endHike();
        await settle();
        expect(storage.clear).toHaveBeenCalledWith("user-a");

        await restart(app);
        expect(getHikeSession().trail).toBeNull();
    });

    it("keeps two hikes in a row apart", async () => {
        const app = await start();
        selectHikeTrail(TRAIL);
        startHike();
        walkTo(0);
        await jest.advanceTimersByTimeAsync(10_000);
        walkTo(10);
        await settle();
        // All at once, before anything is written.
        endHike();
        selectHikeTrail(TRAIL);
        startHike();
        walkTo(100);
        await settle();
        const { track } = getHikeSession().tracking;
        await restart(app);

        expect(getHikeSession().tracking.track).toEqual(track);
        expect(track).toHaveLength(1);
    });

    it("writes the points again after a failed save", async () => {
        const log = jest.spyOn(console, "log").mockImplementation(() => {});
        const app = await start();
        selectHikeTrail(TRAIL);
        startHike();
        await settle();
        storage.save.mockRejectedValueOnce(new Error("disk full"));
        walkTo(0);
        await settle();
        await jest.advanceTimersByTimeAsync(10_000);
        walkTo(10);
        await settle();
        const { track } = getHikeSession().tracking;
        await restart(app);

        expect(getHikeSession().tracking.track).toEqual(track);
        expect(track).toHaveLength(2);
        log.mockRestore();
    });

    it("keeps the hikes of two accounts apart", async () => {
        const first = await start("user-a");
        selectHikeTrail(TRAIL);
        startHike();
        walkTo(0);
        // Another account signs in while the last point is being written.
        void first.stop();
        const second = await start("user-b");
        expect(getHikeSession()).toMatchObject({ trail: null, status: "idle" });
        await settle();
        expect(storage.clear).not.toHaveBeenCalled();

        await second.stop();
        await start("user-a");
        expect(getHikeSession()).toMatchObject({
            trail: TRAIL,
            status: "paused",
            tracking: { track: [ROUTE[0]] },
        });
    });

    it("hides the hike of the last account at once", async () => {
        const first = await start("user-a");
        selectHikeTrail(TRAIL);
        startHike();
        await settle();
        void first.stop();
        let loadTrails = () => {};
        const trailsLoaded = new Promise<void>((resolve) => {
            loadTrails = resolve;
        });
        started.push(
            startHikePersistence(
                "user-b",
                { ...TRAILS, loaded: trailsLoaded },
                async () => storage,
            ),
        );

        expect(getHikeSession()).toMatchObject({ trail: null, status: "idle" });
        loadTrails();
    });

    it("waits for the trails before it brings the hike back", async () => {
        const app = await start();
        selectHikeTrail(TRAIL);
        await settle();
        await app.stop();
        endHike();
        let loadTrails = () => {};
        const trailsLoaded = new Promise<void>((resolve) => {
            loadTrails = resolve;
        });
        const persistence = startHikePersistence(
            "user-a",
            { ...TRAILS, loaded: trailsLoaded },
            async () => storage,
        );
        started.push(persistence);
        await settle();
        expect(getHikeSession().trail).toBeNull();

        loadTrails();
        await persistence.ready;
        expect(getHikeSession().trail).toEqual(TRAIL);
    });

    it("goes on with the hike when the same account signs in again", async () => {
        const first = await start();
        selectHikeTrail(TRAIL);
        startHike();
        walkTo(0);
        await first.stop();
        const session: HikeSession = getHikeSession();
        await start();

        expect(getHikeSession()).toBe(session);
        expect(session.status).toBe("running");
    });

    it.each<[string, () => Promise<HikeStorage | null>]>([
        ["no database", async () => null],
        ["a database that fails", () => Promise.reject(new Error("locked"))],
    ])("works in memory with %s", async (_name, getStorage) => {
        const log = jest.spyOn(console, "log").mockImplementation(() => {});
        const persistence = startHikePersistence("user-a", TRAILS, getStorage);
        started.push(persistence);
        await persistence.ready;
        selectHikeTrail(TRAIL);
        startHike();
        await settle();

        expect(getHikeSession().status).toBe("running");
        log.mockRestore();
    });
});
