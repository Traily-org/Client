import { describe, expect, it } from "vitest";

import {
    AUTO_MIN_ZOOM,
    getAimBearing,
    getFitZoom,
    getLookAheadZoom,
    getReliefSamplePoints,
    getScreenOffset,
    getVisiblePitch,
    lineUpTo,
    metersPerPoint,
    OFF_TRAIL_MIN_ZOOM,
    RELIEF_MIN_PITCH,
    smoothFollowView,
    startFollowMotion,
    toReliefProfile,
} from "./hike-follow-view";

type LngLat = [number, number];

const ORIGIN: LngLat = [6, 45];
const METERS_PER_DEGREE = 111_320;
const SIZE = { width: 400, height: 800 };

/** `ORIGIN` moved by `east` and `north` meters. */
function at(east: number, north: number): LngLat {
    return [
        ORIGIN[0] +
            east / (METERS_PER_DEGREE * Math.cos((ORIGIN[1] * Math.PI) / 180)),
        ORIGIN[1] + north / METERS_PER_DEGREE,
    ];
}

/** `[east, north]` meters of `point` from `ORIGIN`. */
function toMeters([lng, lat]: LngLat): [number, number] {
    return [
        (lng - ORIGIN[0]) *
            METERS_PER_DEGREE *
            Math.cos((ORIGIN[1] * Math.PI) / 180),
        (lat - ORIGIN[1]) * METERS_PER_DEGREE,
    ];
}

describe("lineUpTo", () => {
    it("cuts the line at the distance", () => {
        const points = lineUpTo([at(0, 0), at(0, 100), at(100, 100)], 150);
        expect(points).toHaveLength(3);
        const [lng, lat] = points[2];
        expect(lng).toBeCloseTo(at(50, 100)[0], 6);
        expect(lat).toBeCloseTo(at(50, 100)[1], 6);
    });

    it("keeps the whole line when shorter", () => {
        expect(lineUpTo([at(0, 0), at(0, 50)], 200)).toHaveLength(2);
    });
});

describe("getAimBearing", () => {
    it("faces the route ahead, before a bend", () => {
        // 20 m north, then east: the aim, 40 m along, is north-east.
        const route = [at(0, 0), at(0, 20), at(100, 20)];
        const bearing = getAimBearing(ORIGIN, 0, route, false);
        expect(bearing).toBeGreaterThan(30);
        expect(bearing).toBeLessThan(60);
    });

    it("keeps the walker's heading off the trail", () => {
        const route = [at(0, 0), at(0, 100)];
        expect(getAimBearing(ORIGIN, 200, route, true)).toBe(200);
    });

    it("keeps the walker's heading at the end of the route", () => {
        const route = [at(0, 0), at(0, 2)];
        expect(getAimBearing(ORIGIN, 90, route, false)).toBe(90);
    });
});

describe("getFitZoom", () => {
    it("is unbounded for a straight route ahead of a tilted camera", () => {
        const route = [at(0, 0), at(0, 200)];
        expect(getFitZoom(ORIGIN, route, 0, 72, SIZE)).toBe(Infinity);
    });

    it("pulls back for a route turning aside", () => {
        const route = [at(0, 0), at(0, 30), at(150, 30)];
        const zoom = getFitZoom(ORIGIN, route, 0, 72, SIZE);
        expect(zoom).toBeLessThan(18);
    });

    it("pulls back further when the route goes further aside", () => {
        const near = [at(0, 0), at(60, 0)];
        const far = [at(0, 0), at(120, 0)];
        expect(getFitZoom(ORIGIN, far, 0, 72, SIZE)).toBeLessThan(
            getFitZoom(ORIGIN, near, 0, 72, SIZE),
        );
    });

    it("pulls back for a route turning back behind the walker", () => {
        const route = [at(0, 0), at(0, 20), at(10, 20), at(10, -150)];
        expect(getFitZoom(ORIGIN, route, 0, 72, SIZE)).toBeLessThan(18);
    });
});

describe("getLookAheadZoom", () => {
    it("keeps the chosen zoom when the route ahead shows", () => {
        const route = [at(0, 0), at(0, 300)];
        expect(getLookAheadZoom(ORIGIN, route, null, 0, 72, SIZE, 18)).toBe(18);
    });

    it("stops pulling back at the lowest automatic zoom", () => {
        const route = [at(0, 0), at(2000, 0)];
        expect(getLookAheadZoom(ORIGIN, route, null, 0, 72, SIZE, 18)).toBe(
            AUTO_MIN_ZOOM,
        );
    });

    it("keeps the chosen zoom off the trail when the way back shows", () => {
        const route = [at(0, 0), at(2000, 0)];
        const rejoin = at(10, 10);
        expect(getLookAheadZoom(ORIGIN, route, rejoin, 0, 72, SIZE, 17)).toBe(
            17,
        );
    });

    it("pulls back off the trail to show the way back", () => {
        const route = [at(0, 0), at(2000, 0)];
        const zoom = getLookAheadZoom(
            ORIGIN,
            route,
            at(200, 0),
            0,
            72,
            SIZE,
            18,
        );
        expect(zoom).toBeLessThan(18);
        expect(zoom).toBeGreaterThan(OFF_TRAIL_MIN_ZOOM);
    });

    it("stops pulling back off the trail at its lowest zoom", () => {
        const route = [at(0, 0), at(2000, 0)];
        expect(
            getLookAheadZoom(ORIGIN, route, at(3000, 0), 0, 72, SIZE, 18),
        ).toBe(OFF_TRAIL_MIN_ZOOM);
    });
});

describe("getVisiblePitch", () => {
    // About the camera's distance at zoom 18.
    const DISTANCE = 250;
    const flat = [-200, -100, -50, 20, 40, 60, 90, 120, 160].map((forward) => ({
        forward,
        rise: 0,
    }));

    it("keeps the full tilt on flat ground", () => {
        expect(getVisiblePitch(flat, DISTANCE, 72)).toBe(72);
    });

    it("looks down from higher up when a ridge hides the way on", () => {
        const ridge = [
            { forward: 20, rise: 5 },
            { forward: 40, rise: 10 },
            { forward: 60, rise: 15 },
            { forward: 90, rise: 5 },
            { forward: 120, rise: -5 },
            { forward: 160, rise: -15 },
        ];
        const pitch = getVisiblePitch(ridge, DISTANCE, 72);
        expect(pitch).toBeLessThan(72);
        expect(pitch).toBeGreaterThan(RELIEF_MIN_PITCH);
    });

    it("lifts the camera out of a slope rising behind it", () => {
        // Walking down a 30 % slope: the ground behind rises.
        const slope = [-230, -180, -120, -60, 40, 80, 120].map((forward) => ({
            forward,
            rise: -0.3 * forward,
        }));
        expect(getVisiblePitch(slope, DISTANCE, 72)).toBeLessThan(72);
    });

    it("steepens the relief by the terrain's exaggeration", () => {
        const hill = [
            { forward: 50, rise: 12 },
            { forward: 120, rise: 0 },
        ];
        expect(getVisiblePitch(hill, DISTANCE, 72, 1.5)).toBeLessThan(
            getVisiblePitch(hill, DISTANCE, 72, 1),
        );
    });

    it("never goes below the lowest tilt", () => {
        const wall = [
            { forward: 30, rise: 300 },
            { forward: 60, rise: 0 },
        ];
        expect(getVisiblePitch(wall, DISTANCE, 72)).toBe(RELIEF_MIN_PITCH);
    });
});

describe("relief samples", () => {
    it("samples along the route ahead and straight behind", () => {
        const route = [at(0, 0), at(0, 300)];
        const { behind, ahead } = getReliefSamplePoints(
            ORIGIN,
            0,
            route,
            false,
            250,
            72,
        );
        for (const [lng] of ahead) expect(lng).toBeCloseTo(ORIGIN[0], 6);
        for (const [, lat] of behind) expect(lat).toBeLessThan(ORIGIN[1]);
        // The farthest one under the camera: 250 m away at 72°.
        const [, farthest] = toMeters(behind[behind.length - 1]);
        expect(farthest).toBeCloseTo(-250 * Math.sin((72 * Math.PI) / 180), 0);
    });

    it("samples along the bearing off the trail", () => {
        const { ahead } = getReliefSamplePoints(ORIGIN, 90, [], true, 250, 72);
        for (const [, lat] of ahead) expect(lat).toBeCloseTo(ORIGIN[1], 6);
    });

    it("places the ground along the camera's bearing", () => {
        const profile = toReliefProfile(
            ORIGIN,
            90,
            1000,
            [at(100, 0), at(-50, 0), at(0, 80)],
            [1010, 990, null],
        );
        expect(profile).toHaveLength(2);
        expect(profile[0].forward).toBeCloseTo(100, 0);
        expect(profile[0].rise).toBe(10);
        expect(profile[1].forward).toBeCloseTo(-50, 0);
    });
});

describe("smoothFollowView", () => {
    const view = { bearing: 350, zoom: 18, pitch: 72 };
    const still = startFollowMotion(view);

    /** Zooms of `steps` positions heading for `target`. */
    function zoomsTowards(target: number, steps: number): number[] {
        let motion = still;
        const zooms: number[] = [];
        for (let i = 0; i < steps; i++) {
            motion = smoothFollowView(motion, { ...view, zoom: target });
            zooms.push(motion.view.zoom);
        }
        return zooms;
    }

    it("turns the short way round", () => {
        const next = smoothFollowView(still, { ...view, bearing: 10 });
        expect(next.view.bearing).toBe(10);
    });

    it("spreads a big turn over a few positions", () => {
        const next = smoothFollowView(still, { ...view, bearing: 260 });
        expect(next.view.bearing).toBe(320);
    });

    it("ignores small changes", () => {
        const next = smoothFollowView(still, {
            bearing: 352,
            zoom: 17.9,
            pitch: 71,
        });
        expect(next.view).toEqual(view);
    });

    it("eases the zoom in and out", () => {
        const zooms = zoomsTowards(16, 30);
        const steps = zooms.map(
            (zoom, i) => (i === 0 ? 18 : zooms[i - 1]) - zoom,
        );
        const fastest = steps.indexOf(Math.max(...steps));
        // Speeds up, then slows down.
        expect(fastest).toBeGreaterThan(0);
        expect(steps[fastest + 3]).toBeLessThan(steps[fastest]);
        expect(steps[0]).toBeLessThan(steps[fastest]);
    });

    it("lands on the goal without passing it", () => {
        const zooms = zoomsTowards(16, 30);
        for (const zoom of zooms) expect(zoom).toBeGreaterThanOrEqual(16);
        expect(zooms[zooms.length - 1]).toBe(16);
    });

    it("keeps its speed under the cap", () => {
        const zooms = zoomsTowards(15.5, 30);
        zooms.forEach((zoom, i) => {
            const previous = i === 0 ? 18 : zooms[i - 1];
            expect(previous - zoom).toBeLessThanOrEqual(0.3 + 1e-9);
        });
    });
});

describe("getScreenOffset", () => {
    const view = { bearing: 0, pitch: 60, zoom: 17 };

    it("puts the center on the focus", () => {
        const [dx, dy] = getScreenOffset(ORIGIN, ORIGIN, view, 800) ?? [];
        expect(dx).toBeCloseTo(0, 9);
        expect(dy).toBeCloseTo(0, 9);
    });

    it("puts a point aside at its distance in points, at the center", () => {
        const [dx, dy] = getScreenOffset(ORIGIN, at(10, 0), view, 800) ?? [];
        // About 1.19 m per point at zoom 17 and latitude 45.
        expect(dx).toBeCloseTo(10 / metersPerPoint(17, ORIGIN[1]), 3);
        expect(dy).toBeCloseTo(0, 6);
    });

    it("puts a point ahead higher, squeezed by the tilt", () => {
        const [, flatDy] =
            getScreenOffset(ORIGIN, at(0, 10), { ...view, pitch: 0 }, 800) ??
            [];
        const [, tiltedDy] =
            getScreenOffset(ORIGIN, at(0, 10), view, 800) ?? [];
        expect(flatDy).toBeCloseTo(-10 / metersPerPoint(17, ORIGIN[1]), 3);
        expect(tiltedDy).toBeLessThan(0);
        expect(tiltedDy).toBeGreaterThan(flatDy ?? 0);
    });

    it("turns with the map", () => {
        // Facing east, a point to the north is on the left.
        const [dx] =
            getScreenOffset(ORIGIN, at(0, 10), { ...view, bearing: 90 }, 800) ??
            [];
        expect(dx).toBeLessThan(0);
    });
});
