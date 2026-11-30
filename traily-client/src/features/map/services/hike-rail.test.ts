import { describe, expect, it } from "vitest";

import {
    chase,
    clampToRoute,
    dragToRailMeters,
    lineLength,
    magnetOffset,
    measureRoute,
    nearestRailDistance,
    offsetAhead,
    offsetSideways,
    pointOnRoute,
    railBearing,
    routeFrom,
    sideOffset,
    walkerRailDistance,
} from "./hike-rail";

type LngLat = [number, number];

const ORIGIN: LngLat = [6, 45];
const METERS_PER_DEGREE = 111_320;

/** `ORIGIN` moved by `east` and `north` meters. */
function at(east: number, north: number): LngLat {
    return [
        ORIGIN[0] +
            east / (METERS_PER_DEGREE * Math.cos((ORIGIN[1] * Math.PI) / 180)),
        ORIGIN[1] + north / METERS_PER_DEGREE,
    ];
}

// 100 m north, then 100 m east.
const ROUTE = measureRoute([at(0, 0), at(0, 100), at(100, 100)]);

function expectAt(point: LngLat, east: number, north: number) {
    const [lng, lat] = at(east, north);
    expect(point[0]).toBeCloseTo(lng, 7);
    expect(point[1]).toBeCloseTo(lat, 7);
}

describe("measureRoute", () => {
    it("measures the route", () => {
        expect(ROUTE.length).toBeCloseTo(200, 1);
        expect(ROUTE.cumulative[1]).toBeCloseTo(100, 1);
    });
});

describe("pointOnRoute", () => {
    it("finds the point at a distance", () => {
        expectAt(pointOnRoute(ROUTE, 50), 0, 50);
        expectAt(pointOnRoute(ROUTE, 150), 50, 100);
    });

    it("stays on the route past its ends", () => {
        expectAt(pointOnRoute(ROUTE, -20), 0, 0);
        expectAt(pointOnRoute(ROUTE, 500), 100, 100);
        expect(clampToRoute(ROUTE, 500)).toBe(ROUTE.length);
    });
});

describe("routeFrom", () => {
    it("keeps the route from a distance on", () => {
        const ahead = routeFrom(ROUTE, 50);
        expect(ahead).toHaveLength(3);
        expectAt(ahead[0], 0, 50);
        expect(lineLength(ahead)).toBeCloseTo(150, 1);
    });
});

describe("walkerRailDistance", () => {
    it("puts the walker where the route left ahead starts", () => {
        const upcoming = routeFrom(ROUTE, 120);
        expect(walkerRailDistance(ROUTE, upcoming)).toBeCloseTo(120, 1);
    });
});

describe("railBearing", () => {
    it("faces along the route", () => {
        expect(railBearing(ROUTE, 10)).toBeCloseTo(0, 0);
        expect(railBearing(ROUTE, 150)).toBeCloseTo(90, 0);
    });

    it("turns towards a bend coming", () => {
        const bearing = railBearing(ROUTE, 80);
        expect(bearing).toBeGreaterThan(10);
        expect(bearing).toBeLessThan(80);
    });

    it("keeps the last stretch's direction at the end", () => {
        expect(railBearing(ROUTE, 200)).toBeCloseTo(90, 0);
    });
});

describe("dragToRailMeters", () => {
    it("moves forward when the finger pulls the way down", () => {
        expect(dragToRailMeters(100, 18, 45, 0)).toBeGreaterThan(0);
        expect(dragToRailMeters(-100, 18, 45, 0)).toBeLessThan(0);
    });

    it("moves further when zoomed out and tilted", () => {
        expect(dragToRailMeters(100, 15, 45, 0)).toBeGreaterThan(
            dragToRailMeters(100, 18, 45, 0),
        );
        expect(dragToRailMeters(100, 18, 45, 60)).toBeGreaterThan(
            dragToRailMeters(100, 18, 45, 0),
        );
    });
});

describe("magnetOffset", () => {
    const REACH = 100;

    it("holds the camera back near the route", () => {
        const offset = magnetOffset(10, REACH);
        expect(offset).toBeGreaterThan(0);
        expect(offset).toBeLessThan(4);
    });

    it("lets go more and more towards the reach", () => {
        expect(magnetOffset(80, REACH) / 80).toBeGreaterThan(
            magnetOffset(30, REACH) / 30,
        );
    });

    it("frees the camera past the reach, without a jump", () => {
        expect(magnetOffset(150, REACH)).toBe(150);
        expect(magnetOffset(99.9, REACH)).toBeCloseTo(99.9, 0);
        expect(magnetOffset(-150, REACH)).toBe(-150);
    });

    it("grows with the drag, so the camera never goes back", () => {
        let last = 0;
        for (let dragged = 1; dragged <= 120; dragged++) {
            const offset = magnetOffset(dragged, REACH);
            expect(offset).toBeGreaterThan(last);
            last = offset;
        }
    });
});

describe("sideways", () => {
    it("moves to the right of the bearing", () => {
        expectAt(offsetSideways(ORIGIN, 0, 20), 20, 0);
        expectAt(offsetSideways(ORIGIN, 90, -20), 0, 20);
    });

    it("measures how far right a point lies", () => {
        expect(sideOffset(at(15, 50), ORIGIN, 0)).toBeCloseTo(15, 1);
        expect(sideOffset(at(15, 50), ORIGIN, 180)).toBeCloseTo(-15, 1);
    });
});

describe("chase", () => {
    it("covers 63 % of the way in the smoothing time", () => {
        expect(chase(0, 100, 90, 90)).toBeCloseTo(63.2, 1);
    });

    it("lands the same whatever the frame rate", () => {
        let fast = 0;
        for (let i = 0; i < 6; i++) fast = chase(fast, 100, 16, 90);
        let slow = 0;
        for (let i = 0; i < 2; i++) slow = chase(slow, 100, 48, 90);
        expect(fast).toBeCloseTo(slow, 6);
    });
});

describe("nearestRailDistance", () => {
    it("finds where the route comes closest", () => {
        // Beside the first stretch, 30 m up it.
        expect(nearestRailDistance(ROUTE, at(-20, 30))).toBeCloseTo(30, 0);
        // Beside the second stretch, 40 m along it.
        expect(nearestRailDistance(ROUTE, at(40, 130))).toBeCloseTo(140, 0);
    });

    it("stops at the route's ends", () => {
        expect(nearestRailDistance(ROUTE, at(0, -50))).toBeCloseTo(0, 1);
        expect(nearestRailDistance(ROUTE, at(180, 100))).toBeCloseTo(200, 0);
    });
});

describe("offsetAhead", () => {
    it("moves along the bearing", () => {
        expectAt(offsetAhead(ORIGIN, 0, 30), 0, 30);
        expectAt(offsetAhead(ORIGIN, 90, -30), -30, 0);
    });
});
