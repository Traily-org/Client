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
const MAX_TILT_STRETCH = 2.5;
/**
 * Share of that ground the camera slides by: under the finger's own
 * scale, so the way ahead scrolls by at a readable pace.
 */
const RAIL_DRAG_SPEED = 0.55;

/** Speed of the slide left once the finger lifts, halved every … ms. */
export const RAIL_GLIDE_HALF_LIFE_MS = 200;

/**
 * Screen points around the route where its magnet acts: a sideways drag
 * closer than this is held back, and let go there, the camera springs
 * back onto the route. Further, the camera is free.
 */
export const RAIL_MAGNET_REACH_PT = 90;
/** Share of a sideways drag the camera follows right on the route. */
const RAIL_MAGNET_HOLD = 0.25;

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

/** Distance along the route of its point closest to `point`. */
export function nearestRailDistance(
    route: MeasuredRoute,
    point: LngLat,
): number {
    const metersPerDegreeLng =
        METERS_PER_DEGREE * Math.cos((point[1] * Math.PI) / 180);
    const toXY = ([lng, lat]: LngLat) => [
        (lng - point[0]) * metersPerDegreeLng,
        (lat - point[1]) * METERS_PER_DEGREE,
    ];
    let best = 0;
    let bestGap = Infinity;
    for (let i = 1; i < route.points.length; i++) {
        const [x0, y0] = toXY(route.points[i - 1]);
        const [x1, y1] = toXY(route.points[i]);
        const dx = x1 - x0;
        const dy = y1 - y0;
        const span = dx * dx + dy * dy;
        // Projection of the point (the origin) on the segment.
        const t =
            span > 0
                ? Math.min(1, Math.max(0, -(x0 * dx + y0 * dy) / span))
                : 0;
        const gap = Math.hypot(x0 + dx * t, y0 + dy * t);
        if (gap < bestGap) {
            bestGap = gap;
            best =
                route.cumulative[i - 1] +
                t * (route.cumulative[i] - route.cumulative[i - 1]);
        }
    }
    return best;
}

/** `point` moved `meters` ahead along `bearing` (back when negative). */
export function offsetAhead(
    point: LngLat,
    bearing: number,
    meters: number,
): LngLat {
    return offsetSideways(point, bearing - 90, meters);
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
 * The camera's offset from the route for a sideways drag of `dragged`
 * meters: held back near the route (a quarter of the drag right on it),
 * then more and more free, and fully free past `reach`. The same curve
 * draws the camera in when the drag comes back towards the route.
 */
export function magnetOffset(dragged: number, reach: number): number {
    if (reach <= 0) return dragged;
    const x = Math.abs(dragged) / reach;
    if (x >= 1) return dragged;
    const smooth = x * x * (3 - 2 * x);
    return dragged * (RAIL_MAGNET_HOLD + (1 - RAIL_MAGNET_HOLD) * smooth);
}

/**
 * `point` moved `meters` to the right of `bearing` (to the left when
 * negative).
 */
export function offsetSideways(
    point: LngLat,
    bearing: number,
    meters: number,
): LngLat {
    const right = ((bearing + 90) * Math.PI) / 180;
    const metersPerDegreeLng =
        METERS_PER_DEGREE * Math.cos((point[1] * Math.PI) / 180);
    return [
        point[0] + (meters * Math.sin(right)) / metersPerDegreeLng,
        point[1] + (meters * Math.cos(right)) / METERS_PER_DEGREE,
    ];
}

/**
 * How far `point` lies to the right of `origin` facing `bearing`, in
 * meters (negative on the left).
 */
export function sideOffset(
    point: LngLat,
    origin: LngLat,
    bearing: number,
): number {
    const metersPerDegreeLng =
        METERS_PER_DEGREE * Math.cos((origin[1] * Math.PI) / 180);
    const east = (point[0] - origin[0]) * metersPerDegreeLng;
    const north = (point[1] - origin[1]) * METERS_PER_DEGREE;
    const right = ((bearing + 90) * Math.PI) / 180;
    return east * Math.sin(right) + north * Math.cos(right);
}

/**
 * `value` moved towards `target` over `elapsed` ms, covering 63 % of the
 * way every `smoothing` ms: a motion that eases into its target, whatever
 * the frame rate.
 */
export function chase(
    value: number,
    target: number,
    elapsed: number,
    smoothing: number,
): number {
    if (smoothing <= 0) return target;
    return value + (target - value) * (1 - Math.exp(-elapsed / smoothing));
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
    return points * metersPerPoint(zoom, latitude) * stretch * RAIL_DRAG_SPEED;
}
