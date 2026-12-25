import type { LngLat } from "../types";
import { measureLine } from "./polyline";

/**
 * Furthest a point left out may be from the simplified track, in meters: the
 * GPS is no more precise than that.
 */
export const SIMPLIFY_TOLERANCE_M = 5;

type Point = [number, number];

/** Distance from `p` to the segment between `a` and `b`. */
function distanceToSegment([px, py]: Point, [ax, ay]: Point, [bx, by]: Point) {
    const dx = bx - ax;
    const dy = by - ay;
    const squared = dx * dx + dy * dy;
    // A loop closes on itself: its ends are the same point.
    const along =
        squared === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / squared;
    const t = Math.min(Math.max(along, 0), 1);
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/**
 * The same line with fewer points (Douglas-Peucker): keeps its ends and every
 * turn further than `toleranceM` from the straight line. Without recursion,
 * which a long track could take too deep.
 */
export function simplifyLine(
    points: LngLat[],
    toleranceM = SIMPLIFY_TOLERANCE_M,
): LngLat[] {
    if (points.length <= 2) return points;
    const { xy } = measureLine(points);
    const last = points.length - 1;
    const kept = new Set([0, last]);
    const spans: [number, number][] = [[0, last]];
    for (let span = spans.pop(); span; span = spans.pop()) {
        const [from, to] = span;
        let furthest = from;
        let distance = toleranceM;
        for (let i = from + 1; i < to; i++) {
            const d = distanceToSegment(xy[i], xy[from], xy[to]);
            if (d > distance) {
                furthest = i;
                distance = d;
            }
        }
        if (furthest === from) continue;
        kept.add(furthest);
        spans.push([from, furthest], [furthest, to]);
    }
    return points.filter((_point, i) => kept.has(i));
}
