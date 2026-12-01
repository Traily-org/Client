import { describe, expect, it } from "vitest";

import {
    getOfflineBounds,
    getOfflinePackName,
    getPacksToDelete,
    MAX_OFFLINE_PACKS,
    OFFLINE_MARGIN_M,
} from "./offline-trail-plan";

const METERS_PER_DEGREE = 111_320;

describe("offline trail plan", () => {
    it("names one map per trail, base map and 3D", () => {
        expect(
            getOfflinePackName({ trailId: "42", mode: "topo", terrain: false }),
        ).toBe("trail-42-topo");
        expect(
            getOfflinePackName({
                trailId: "42",
                mode: "satellite",
                terrain: true,
            }),
        ).toBe("trail-42-satellite-3d");
    });

    it("keeps a margin around the route, north-east corner first", () => {
        const [[east, north], [west, south]] = getOfflineBounds([
            [6, 45],
            [6.01, 45.02],
        ]);
        const margin = OFFLINE_MARGIN_M / METERS_PER_DEGREE;
        expect(north).toBeCloseTo(45.02 + margin, 6);
        expect(south).toBeCloseTo(45 - margin, 6);
        // Wider in degrees of longitude, away from the equator.
        expect(east - 6.01).toBeGreaterThan(margin);
        expect(6 - west).toBeCloseTo(east - 6.01, 9);
    });

    it("deletes the oldest trail maps past the limit", () => {
        const packs = Array.from({ length: MAX_OFFLINE_PACKS + 1 }, (_, i) => ({
            name: `trail-${i}-topo`,
            savedAt: i,
        }));
        packs.push({ name: "someone-else", savedAt: -1 });
        // The oldest one, asked for again, stays: the next oldest goes.
        expect(getPacksToDelete(packs, "trail-0-topo")).toEqual([
            "trail-1-topo",
        ]);
        expect(
            getPacksToDelete(packs, `trail-${MAX_OFFLINE_PACKS}-topo`),
        ).toEqual(["trail-0-topo"]);
    });
});
