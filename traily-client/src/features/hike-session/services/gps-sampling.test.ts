import type { LocationFix } from "../types";
import { SIGNAL_LOST_MS } from "./hike-location";
import {
    BACKGROUND_BATCH_MS,
    createPaceMeter,
    type Pace,
    SAMPLING,
    SLOWER_AFTER_MS,
} from "./gps-sampling";
import { offsetBy } from "./polyline";

/** Fixes a second apart at the speeds given, in m/s; the pace after each. */
function follow(
    speeds: number[],
    meter = createPaceMeter(),
    measured = true,
): Pace[] {
    let north = 0;
    return speeds.map((speed, i) => {
        north += speed;
        const fix: LocationFix = {
            lngLat: offsetBy([6.1, 45.8], 0, north),
            accuracyM: 5,
            timestamp: (i + 1) * 1000,
            speedMps: measured ? speed : null,
        };
        return meter.add(fix);
    });
}

const at = (speed: number, seconds: number) =>
    Array<number>(seconds).fill(speed);
const last = <T>(values: T[]) => values[values.length - 1];

describe("pace meter", () => {
    it.each<[number, Pace]>([
        [0, "still"],
        [0.6, "slow"],
        [1.3, "walking"],
        [2.8, "fast"],
    ])("tells the pace at %s m/s", (speed, pace) => {
        expect(last(follow(at(speed, 120)))).toBe(pace);
    });

    it("measures the way made when the phone gives no speed", () => {
        expect(last(follow(at(2.8, 120), createPaceMeter(), false))).toBe(
            "fast",
        );
        expect(last(follow(at(0, 120), createPaceMeter(), false))).toBe(
            "still",
        );
    });

    it("speeds up within seconds, slows down only after a while", () => {
        const paces = follow([...at(0, 120), ...at(1.3, 60)]);
        const started = paces.indexOf("walking", 120) - 120;
        expect(started).toBeGreaterThan(0);
        expect(started).toBeLessThan(20);

        const stopping = follow([...at(1.3, 60), ...at(0, 120)]).slice(60);
        const slower = stopping.findIndex((pace) => pace !== "walking");
        expect(slower * 1000).toBeGreaterThanOrEqual(SLOWER_AFTER_MS);
    });

    it("doesn't change at each step around a threshold", () => {
        const speeds = Array.from({ length: 600 }, (_, i) =>
            i % 2 ? 1.15 : 0.75,
        );
        expect(new Set(follow(speeds)).size).toBe(1);
        // A short stop, to look at a flower.
        const stop = follow([...at(1.3, 60), ...at(0, 15), ...at(1.3, 60)]);
        expect(new Set(stop)).toEqual(new Set(["walking"]));
    });

    it("isn't fooled by a glitch", () => {
        const meter = createPaceMeter();
        follow(at(0, 120), meter);
        const glitch = (changes: Partial<LocationFix>) =>
            meter.add({
                lngLat: [6.2, 45.9],
                accuracyM: 5,
                timestamp: 121_000,
                speedMps: null,
                ...changes,
            });
        expect(glitch({})).toBe("still");
        expect(glitch({ speedMps: 60 })).toBe("still");
        expect(glitch({ accuracyM: 500, speedMps: 2 })).toBe("still");
    });
});

describe("sampling", () => {
    const modes = [SAMPLING.normal, SAMPLING.saver];

    it("asks for fixes less often the slower the walk", () => {
        for (const { still, slow, walking, fast } of modes) {
            expect(still.intervalMs).toBeGreaterThanOrEqual(slow.intervalMs);
            expect(slow.intervalMs).toBeGreaterThan(walking.intervalMs);
            expect(walking.intervalMs).toBeGreaterThan(fast.intervalMs);
        }
    });

    it("saves more in battery saver, at every pace", () => {
        for (const pace of ["still", "slow", "walking", "fast"] as const) {
            expect(SAMPLING.saver[pace].intervalMs).toBeGreaterThan(
                SAMPLING.normal[pace].intervalMs,
            );
            expect(SAMPLING.saver[pace].precise).toBe(false);
        }
    });

    it("never waits long enough for the signal to look lost", () => {
        for (const mode of modes) {
            for (const { intervalMs } of Object.values(mode)) {
                expect(BACKGROUND_BATCH_MS + intervalMs).toBeLessThan(
                    SIGNAL_LOST_MS,
                );
            }
        }
    });

    it("keeps the track when stuck on the sparsest one off screen", () => {
        // Android can't change it before the app is back on screen.
        const walkedM = (SAMPLING.saver.still.intervalMs / 1000) * 1.4;
        expect(walkedM).toBeLessThan(15);
    });
});
