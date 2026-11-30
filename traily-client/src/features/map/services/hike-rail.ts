/**
 * The camera rail of a hike: while the hike runs, dragging the map slides
 * the camera along the route, as on a rail, to look at the way ahead (or
 * back) wherever the walker is. A position on the rail is a distance
 * along the route, in meters from its start.
 */

import { AIM_AHEAD_M, metersPerPoint } from "./hike-follow-view";

type LngLat = [number, number];

const METERS_PER_DEGREE = 111_320;

/**
 * Most ground meters a dragged screen point stands for, against the flat
 * scale: the tilt stretches the ground away from the camera.
 */
const MAX_TILT_STRETCH = 3;

/** Speed of the slide left once the finger lifts, halved every … ms. */
export const RAIL_GLIDE_HALF_LIFE_MS = 250;

/** A route measured once, to move along it. */
export interface MeasuredRoute {
    points: LngLat[];
    /** Distance from the start to each point, in meters. */
    cumulative: number[];
    length: number;
}

function metersBetween(a: LngLat, b: LngLat): number {
    const metersPerDegreeLng =
        METERS_PER_DEGREE * Math.cos((a[1] * Math.PI) / 180);
    return Math.hypot(
        (b[0] - a[0]) * metersPerDegreeLng,
        (b[1] - a[1]) * METERS_PER_DEGREE,
    );
}

// Routes are measured again at each drag move: once per route array.
const measured = new WeakMap<LngLat[], MeasuredRoute>();

export function measureRoute(points: LngLat[]): MeasuredRoute {
    const cached = measured.get(points);
    if (cached) return cached;
    const cumulative = [0];
    for (let i = 1; i < points.length; i++) {
        cumulative.push(
            cumulative[i - 1] + metersBetween(points[i - 1], points[i]),
        );
    }
    const route = {
        points,
        cumulative,
        length: cumulative[cumulative.length - 1] ?? 0,
    };
    measured.set(points, route);
    return route;
}

/** Length of a line, in meters. */
export function lineLength(line: LngLat[]): number {
    let length = 0;
    for (let i = 1; i < line.length; i++) {
        length += metersBetween(line[i - 1], line[i]);
    }
    return length;
}

export function clampToRoute(route: MeasuredRoute, distance: number): number {
    return Math.min(Math.max(distance, 0), route.length);
}

/** Index of the segment ending past `distance` (1 at least). */
function segmentAt(route: MeasuredRoute, distance: number): number {
    let low = 1;
    let high = route.points.length - 1;
    while (low < high) {
        const middle = (low + high) >> 1;
        if (route.cumulative[middle] < distance) low = middle + 1;
        else high = middle;
    }
    return low;
}

/** Point `distance` meters along the route, kept on it. */
export function pointOnRoute(route: MeasuredRoute, distance: number): LngLat {
    if (route.points.length < 2) return route.points[0];
    const d = clampToRoute(route, distance);
    const i = segmentAt(route, d);
    const span = route.cumulative[i] - route.cumulative[i - 1];
    const t = span > 0 ? (d - route.cumulative[i - 1]) / span : 0;
    const [lng0, lat0] = route.points[i - 1];
    const [lng1, lat1] = route.points[i];
    return [lng0 + (lng1 - lng0) * t, lat0 + (lat1 - lat0) * t];
}

/** The route from `distance` meters on to its end. */
export function routeFrom(route: MeasuredRoute, distance: number): LngLat[] {
    if (route.points.length < 2) return route.points;
    const d = clampToRoute(route, distance);
    const ahead = [pointOnRoute(route, d)];
    for (let i = segmentAt(route, d); i < route.points.length; i++) {
        if (route.cumulative[i] > d) ahead.push(route.points[i]);
    }
    return ahead;
}

/**
 * Where the walker is on the rail: the route's length less what is left
 * ahead of their progress.
 */
export function walkerRailDistance(
    route: MeasuredRoute,
    upcomingRoute: LngLat[],
): number {
    return clampToRoute(route, route.length - lineLength(upcomingRoute));
}

/**
 * Bearing the camera faces at `distance` on the rail: along the route,
 * towards its point `AIM_AHEAD_M` further, or along its last stretch at
 * the end.
 */
export function railBearing(route: MeasuredRoute, distance: number): number {
    const d = clampToRoute(route, distance);
    const from =
        d + AIM_AHEAD_M <= route.length
            ? pointOnRoute(route, d)
            : pointOnRoute(route, Math.max(0, route.length - AIM_AHEAD_M));
    const to = pointOnRoute(route, Math.min(route.length, d + AIM_AHEAD_M));
    const metersPerDegreeLng =
        METERS_PER_DEGREE * Math.cos((from[1] * Math.PI) / 180);
    const east = (to[0] - from[0]) * metersPerDegreeLng;
    const north = (to[1] - from[1]) * METERS_PER_DEGREE;
    return ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
}

/**
 * Meters along the rail for a drag of `points` screen points down the
 * screen (pulling the way ahead closer moves forward). The ground scale at
 * the camera's focus, stretched by the tilt.
 */
export function dragToRailMeters(
    points: number,
    zoom: number,
    latitude: number,
    pitch: number,
): number {
    const stretch = Math.min(
        MAX_TILT_STRETCH,
        1 / Math.cos((pitch * Math.PI) / 180),
    );
    return points * metersPerPoint(zoom, latitude) * stretch;
}
