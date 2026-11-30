import { describe, expect, it } from "vitest";

import {
    clampToRoute,
    dragToRailMeters,
    lineLength,
    measureRoute,
    pointOnRoute,
    railBearing,
    routeFrom,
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
