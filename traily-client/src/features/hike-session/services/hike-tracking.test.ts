import {
    addFix,
    BACK_ON_TRAIL_FIXES,
    isGlitch,
    NO_TRACKING,
    OFF_TRAIL_FIXES,
    splitTrack,
    startStretch,
} from "./hike-tracking";
import { offsetBy } from "./polyline";
import type { HikeTracking, LngLat, LocationFix } from "../types";

const START: LngLat = [6.1, 45.9];
/** 2 km due north. */
const ROUTE: LngLat[] = [START, offsetBy(START, 0, 2000)];

/** Point `north` meters up the route, `east` meters aside. */
function at(north: number, east = 0): LngLat {
    return offsetBy(START, east, north);
}

function fix(lngLat: LngLat, seconds: number, accuracyM = 5): LocationFix {
    return { lngLat, accuracyM, timestamp: seconds * 1000 };
}

/** Adds fixes 10 s apart (walking pace for steps under 40 m). */
function walk(
    points: LngLat[],
    tracking = NO_TRACKING,
    startSeconds = 0,
): HikeTracking {
    return points.reduce(
        (current, point, i) =>
            addFix(current, fix(point, startSeconds + i * 10), ROUTE),
        tracking,
    );
}

describe("hike tracking", () => {
    it("moves along the route and records the walker's track", () => {
        const tracking = walk([at(0), at(10, 3), at(20, -2), at(30)]);
        expect(tracking.progressM).toBeCloseTo(30, 0);
        expect(tracking.routeLengthM).toBeCloseTo(2000, 0);
        expect(tracking.track).toHaveLength(4);
        expect(tracking.distanceM).toBeGreaterThan(30);
        expect(tracking.offTrail).toBe(false);
        // Drawn on the route, not where the noisy fix was.
        expect(tracking.position?.[0]).toBeCloseTo(START[0]);
    });

    it("doesn't count the GPS noise as distance when standing still", () => {
        const still = [at(0), at(2, 1), at(-1, -2), at(1, 2), at(0, -1)];
        const tracking = walk(still);
        expect(tracking.distanceM).toBe(0);
        expect(tracking.track).toHaveLength(1);
    });

    it("drops imprecise fixes and fixes too far to be walked", () => {
        const last = fix(at(0), 0);
        expect(isGlitch(fix(at(10), 10, 80), last)).toBe(true);
        expect(isGlitch(fix(at(2000), 10), last)).toBe(true);
        expect(isGlitch(fix(at(30), 10), last)).toBe(false);
        // Far enough in time, a real jump goes through.
        expect(isGlitch(fix(at(2000), 600), last)).toBe(false);

        const tracking = walk([at(0), at(10)]);
        expect(addFix(tracking, fix(at(10, 2000), 20), ROUTE)).toBe(tracking);
    });

    it("goes off the trail after a few fixes away, back after a few near", () => {
        let tracking = walk([at(0), at(20)]);
        const away = [at(30, 30), at(40, 35), at(50, 35), at(60, 35)];
        tracking = walk(away.slice(0, OFF_TRAIL_FIXES - 1), tracking, 20);
        expect(tracking.offTrail).toBe(false);
        tracking = walk(away.slice(OFF_TRAIL_FIXES - 1), tracking, 40);
        expect(tracking.offTrail).toBe(true);
        expect(tracking.distanceToRouteM).toBeCloseTo(35, 0);
        // Off since the fix that tipped it, heading back to the closest
        // point of the route.
        expect(tracking.offTrailSince).toBe(40_000);
        expect(tracking.rejoinPoint?.[0]).toBeCloseTo(START[0]);
        expect(tracking.rejoinPoint?.[1]).toBeCloseTo(at(60)[1], 4);
        tracking = walk([at(70, 35)], tracking, 60);
        expect(tracking.offTrailSince).toBe(40_000);

        const back = [at(70, 5), at(80), at(90)];
        tracking = walk(back.slice(0, BACK_ON_TRAIL_FIXES - 1), tracking, 80);
        expect(tracking.offTrail).toBe(true);
        tracking = walk(back.slice(BACK_ON_TRAIL_FIXES - 1), tracking, 100);
        expect(tracking.offTrail).toBe(false);
        expect(tracking.rejoinPoint).toBeNull();
        expect(tracking.offTrailSince).toBeNull();
    });

    it("ignores one stray fix past the threshold", () => {
        const tracking = walk([at(0), at(10), at(20, 40), at(30)]);
        expect(tracking.offTrail).toBe(false);
    });

    it("skips the part of the route left out by a detour", () => {
        let tracking = walk([at(0), at(30), at(60)]);
        // Around a blocked bit, 50 m aside, back on the route at 400 m.
        const detour = [100, 140, 180, 220, 260, 300, 340, 380].map((n) =>
            at(n, 50),
        );
        tracking = walk(detour, tracking, 30);
        expect(tracking.offTrail).toBe(true);
        expect(tracking.progressM).toBeCloseTo(60, 0);
        // The way back leads to the route beside the walker, past the
        // blocked bit.
        expect(tracking.rejoinPoint?.[1]).toBeCloseTo(at(380)[1], 4);
        tracking = walk([at(400), at(410), at(420)], tracking, 120);
        expect(tracking.offTrail).toBe(false);
        expect(tracking.progressM).toBeCloseTo(420, 0);
    });

    it("never moves the progress back on a U-turn", () => {
        let tracking = walk([at(0), at(30), at(60), at(90)]);
        tracking = walk([at(70), at(50), at(30)], tracking, 40);
        expect(tracking.progressM).toBeCloseTo(90, 0);
        // Walking the route backwards: facing south.
        expect(tracking.heading).toBeCloseTo(180);
    });

    it("faces the route on it, the way walked off it", () => {
        let tracking = walk([at(0), at(30)]);
        expect(tracking.heading).toBeCloseTo(0);
        tracking = walk(
            [at(30, 25), at(30, 50), at(30, 75), at(30, 100)],
            tracking,
            20,
        );
        expect(tracking.offTrail).toBe(true);
        expect(tracking.heading).toBeCloseTo(90, 0);
    });

    it("doesn't match the end of a loop closing near its start", () => {
        const loop: LngLat[] = [
            START,
            offsetBy(START, 0, 500),
            offsetBy(START, 500, 500),
            offsetBy(START, 500, 0),
            offsetBy(START, 15, 0),
        ];
        const tracking = addFix(NO_TRACKING, fix(at(0), 0), loop);
        expect(tracking.progressM).toBeCloseTo(0, 0);
    });

    it("starts a new stretch after a pause, without counting the gap", () => {
        const before = walk([at(0), at(30)]);
        const resumed = startStretch(before);
        const after = walk([at(330), at(360)], resumed, 600);
        expect(after.segmentStarts).toEqual([2]);
        expect(after.track).toHaveLength(4);
        expect(after.distanceM).toBeCloseTo(60, 0);
        expect(splitTrack(after)).toEqual([
            after.track.slice(0, 2),
            after.track.slice(2),
        ]);
    });

    it("records where the walker resumes, even without having moved", () => {
        const after = walk([at(1)], startStretch(walk([at(0)])), 600);
        expect(after.track).toHaveLength(2);
        expect(after.distanceM).toBe(0);
    });

    it("starts a single stretch for pauses in a row, none before a track", () => {
        expect(startStretch(NO_TRACKING).segmentStarts).toEqual([]);
        const twice = startStretch(startStretch(walk([at(0)])));
        expect(twice.segmentStarts).toEqual([1]);
        expect(splitTrack(NO_TRACKING)).toEqual([]);
    });

    it("doesn't take the way across a pause as the direction of travel", () => {
        const east = walk([at(100, 100), at(100, 120), at(100, 140)]);
        const after = walk([at(400, 100)], startStretch(east), 600);
        expect(after.heading).toBe(east.heading);
    });

    it("tells the speed and altitude of the last fix kept", () => {
        const first = addFix(
            NO_TRACKING,
            { ...fix(at(0), 0), speedMps: 1.2, altitudeM: 1000 },
            ROUTE,
        );
        expect(first).toMatchObject({ speedMps: 1.2, altitudeM: 1000 });
        const glitch = addFix(
            first,
            { ...fix(at(900), 1), speedMps: 90, altitudeM: 5 },
            ROUTE,
        );
        expect(glitch).toMatchObject({ speedMps: 1.2, altitudeM: 1000 });
    });

    it("smooths the altitude, and keeps it when a fix has none", () => {
        const first = addFix(
            NO_TRACKING,
            { ...fix(at(0), 0), altitudeM: 1000 },
            ROUTE,
        );
        const jumpy = addFix(
            first,
            { ...fix(at(1), 1), altitudeM: 1010 },
            ROUTE,
        );
        expect(jumpy.altitudeM).toBeGreaterThan(1000);
        expect(jumpy.altitudeM).toBeLessThan(1005);
        const without = addFix(jumpy, fix(at(2), 2), ROUTE);
        expect(without.altitudeM).toBe(jumpy.altitudeM);
        expect(without.speedMps).toBeNull();
    });
});

/** Repeatable random numbers, around 0 with a spread of 1. */
function createNoise(seed: number) {
    let state = seed;
    const random = () => {
        state = (state * 1_664_525 + 1_013_904_223) % 2 ** 32;
        return (state + 1) / (2 ** 32 + 1);
    };
    return () =>
        Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
}

/**
 * Fixes of a real GPS walking up the route at `speed`: its error drifts
 * slowly around the walker, by a few meters.
 */
function noisyWalk(
    {
        speed,
        seconds,
        every,
    }: { speed: number; seconds: number; every: number },
    seed: number,
): HikeTracking {
    const noise = createNoise(seed);
    const SPREAD_M = 4;
    const keep = Math.exp(-every / 30);
    const renew = Math.sqrt(1 - keep ** 2) * SPREAD_M;
    let [east, north] = [noise() * SPREAD_M, noise() * SPREAD_M];
    let tracking = NO_TRACKING;
    for (let t = 0; t <= seconds; t += every) {
        tracking = addFix(
            tracking,
            {
                ...fix(at(speed * t + north, east), t, 6),
                speedMps: Math.abs(speed + noise() * 0.08),
            },
            ROUTE,
        );
        east = east * keep + noise() * renew;
        north = north * keep + noise() * renew;
    }
    return tracking;
}

describe("hike tracking on noisy traces", () => {
    const SEEDS = [1, 2, 3, 4, 5];

    it.each(SEEDS)("adds next to nothing in an hour of rest (%s)", (seed) => {
        const rest = noisyWalk({ speed: 0, seconds: 3600, every: 5 }, seed);
        expect(rest.distanceM).toBeLessThan(60);
    });

    it.each(SEEDS)("measures a walk within 5 %% (%s)", (seed) => {
        for (const every of [1, 2, 5]) {
            const { distanceM } = noisyWalk(
                { speed: 1.25, seconds: 1500, every },
                seed,
            );
            expect(Math.abs(distanceM - 1875) / 1875).toBeLessThan(0.05);
        }
    });

    it("drops a jump the measured speed rules out", () => {
        const slow = { speedMps: 0.5 };
        const last = { ...fix(at(0), 0), ...slow };
        const jump = { ...fix(at(0, 22), 5), ...slow };
        expect(isGlitch(jump, last)).toBe(true);
        // Without a speed, a runner could have made it.
        expect(isGlitch({ ...jump, speedMps: null }, last)).toBe(false);
        // Nothing tells the speed between two fixes far apart in time.
        expect(isGlitch({ ...jump, timestamp: 15_000 }, last)).toBe(false);
    });

    it("keeps the fixes of someone who starts running", () => {
        const last = { ...fix(at(0), 0), speedMps: 0 };
        const next = { ...fix(at(16), 5), speedMps: 3.5 };
        expect(isGlitch(next, last)).toBe(false);
    });

    it("records a very slow climb, by longer steps", () => {
        const points = Array.from({ length: 60 }, (_, i) => at(i * 2));
        const climb = points.reduce(
            (current, point, i) =>
                addFix(
                    current,
                    { ...fix(point, i * 10), speedMps: 0.2 },
                    ROUTE,
                ),
            NO_TRACKING,
        );
        expect(climb.distanceM).toBeGreaterThan(100);
    });

    it("smooths the altitude alike however often the fixes come", () => {
        const climbTo = (every: number) => {
            let tracking = NO_TRACKING;
            for (let t = 0; t <= 20; t += every) {
                tracking = addFix(
                    tracking,
                    { ...fix(at(t), t), altitudeM: t === 0 ? 1000 : 1010 },
                    ROUTE,
                );
            }
            return tracking.altitudeM ?? 0;
        };
        expect(climbTo(5)).toBeCloseTo(climbTo(1), 5);
    });
});
