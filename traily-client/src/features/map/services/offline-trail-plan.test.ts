import { describe, expect, it } from "vitest";

import {
    describePackCounts,
    getOfflineBounds,
    getOfflinePacks,
    getOverallPercentage,
    getPacksToDelete,
    MAX_OFFLINE_PACKS,
    OFFLINE_ELEVATION_MAX_ZOOM,
    OFFLINE_MARGIN_M,
    OFFLINE_MAX_ZOOMS,
} from "./offline-trail-plan";

const METERS_PER_DEGREE = 111_320;

describe("offline trail plan", () => {
    it("plans the base map shown, without relief in 2D", () => {
        expect(
            getOfflinePacks({ trailId: "42", mode: "topo", terrain: false }),
        ).toEqual([
            {
                name: "trail-v4-42-topo",
                mode: "topo",
                minZoom: 6,
                maxZoom: OFFLINE_MAX_ZOOMS.topo,
                elevation: false,
            },
        ]);
    });

    it("plans the relief on its own, coarser, in 3D", () => {
        const packs = getOfflinePacks({
            trailId: "42",
            mode: "satellite",
            terrain: true,
        });
        expect(packs.map(({ name }) => name)).toEqual([
            "trail-v4-42-satellite",
            "trail-v4-42-relief",
        ]);
        // The satellite imagery without its heavy coarse tiles.
        expect(packs[0]).toMatchObject({ minZoom: 10, maxZoom: 15 });
        // The relief over the light relief map tiles.
        expect(packs[1]).toMatchObject({
            mode: "topo",
            maxZoom: OFFLINE_ELEVATION_MAX_ZOOM,
            elevation: true,
        });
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

    it("deletes the oldest trail packs past the limit", () => {
        const packs = Array.from({ length: MAX_OFFLINE_PACKS + 1 }, (_, i) => ({
            name: `trail-v4-${i}-topo`,
            savedAt: i,
        }));
        packs.push({ name: "someone-else", savedAt: -1 });
        // The oldest one, asked for again, stays: the next oldest goes.
        expect(getPacksToDelete(packs, ["trail-v4-0-topo"])).toEqual([
            "trail-v4-1-topo",
        ]);
        // Two asked for: room for one less of the others.
        expect(
            getPacksToDelete(packs, [
                `trail-v4-${MAX_OFFLINE_PACKS}-topo`,
                "trail-v4-new-relief",
            ]),
        ).toEqual(["trail-v4-1-topo", "trail-v4-0-topo"]);
    });

    it("deletes the trail packs of an older version", () => {
        const packs = [
            { name: "trail-v3-42-satellite", savedAt: 5 },
            { name: "trail-v4-42-satellite", savedAt: 6 },
        ];
        expect(getPacksToDelete(packs, ["trail-v4-42-satellite"])).toEqual([
            "trail-v3-42-satellite",
        ]);
    });

    it("adds up the packs downloaded in turn", () => {
        expect(getOverallPercentage(0, 2, 50)).toBe(25);
        expect(getOverallPercentage(1, 2, 50)).toBe(75);
        expect(getOverallPercentage(0, 1, 40)).toBe(40);
    });

    it("sums up a download for the development log", () => {
        expect(
            describePackCounts(
                {
                    completedResourceSize: 12_400_000,
                    completedResourceCount: 245,
                    requiredResourceCount: 245,
                    erroredResourceCount: 3,
                },
                18_400,
            ),
        ).toBe("12.4 MB, 245/245 resources, 3 failed, 18 s");
        expect(describePackCounts({}, null)).toBe("");
    });
});
