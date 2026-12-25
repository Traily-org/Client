import type { HikeElevation } from "../types";
import {
    addAltitude,
    ELEVATION_MIN_STEP_M,
    NO_ELEVATION,
    skipClimb,
} from "./hike-elevation";

/** Adds altitudes received 5 s apart. */
function hike(altitudes: (number | null)[], from = NO_ELEVATION) {
    return altitudes.reduce<HikeElevation>(
        (elevation, altitude) => addAltitude(elevation, altitude, 5),
        from,
    );
}

/** From one altitude to another at 0.2 m/s, then a while at the top. */
function slope(from: number, to: number): number[] {
    const steps = Math.abs(to - from);
    const climb = Array.from(
        { length: steps + 1 },
        (_, i) => from + Math.sign(to - from) * i,
    );
    return [...climb, ...Array.from({ length: 60 }, () => to)];
}

describe("hike elevation", () => {
    it("is unknown without any altitude", () => {
        expect(hike([null, null])).toEqual(NO_ELEVATION);
        expect(hike([null, 1000])).toMatchObject({ gainM: 0, lossM: 0 });
    });

    it("counts the climbs and the descents apart", () => {
        const { gainM, lossM } = hike([
            ...slope(1000, 1300),
            ...slope(1300, 1100),
        ]);
        expect(Math.abs(gainM! - 300)).toBeLessThan(ELEVATION_MIN_STEP_M);
        expect(Math.abs(lossM! - 200)).toBeLessThan(ELEVATION_MIN_STEP_M);
    });

    it("doesn't count the GPS noise at rest", () => {
        const noise = Array.from(
            { length: 2_000 },
            (_, i) => 1000 + 12 * Math.sin(i * 1.7),
        );
        expect(hike(noise)).toMatchObject({ gainM: 0, lossM: 0 });
    });

    it("doesn't count the climb made during a pause", () => {
        const before = hike(slope(1000, 1100));
        const after = hike(slope(1500, 1500), skipClimb(before));
        expect(after.gainM).toBe(before.gainM);
        expect(skipClimb(NO_ELEVATION)).toEqual(NO_ELEVATION);
    });
});
