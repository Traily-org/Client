import { getBounds } from "@/utils/bounds";

import type { LngLat, TrailRoute } from "../types";

/** Middle of a trail's bounding box. */
function centerOf(trail: TrailRoute): LngLat {
    const [west, south, east, north] = getBounds(trail.route);
    return [(west + east) / 2, (south + north) / 2];
}

/**
 * Squared distance on a flat map, longitude shrunk by the latitude: enough
 * to rank trails a few kilometers apart.
 */
function distanceScore(a: LngLat, b: LngLat): number {
    const shrink = Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
    const dx = (a[0] - b[0]) * shrink;
    const dy = a[1] - b[1];
    return dx * dx + dy * dy;
}

/**
 * Order in which the preview swipes through the trails: the trail the user
 * started from (`anchorId`) first, then the others from nearest to farthest.
 * Stays the same while swiping, so swiping back shows the previous trail.
 * Empty when the anchor is not among the trails.
 */
export function carouselOrder(
    trails: TrailRoute[],
    anchorId: string,
): string[] {
    const anchor = trails.find((trail) => trail.id === anchorId);
    if (!anchor) return [];
    const center = centerOf(anchor);
    const others = trails
        .filter((trail) => trail.id !== anchorId)
        .map((trail) => ({
            id: trail.id,
            score: distanceScore(center, centerOf(trail)),
        }))
        .sort((a, b) => a.score - b.score)
        .map((trail) => trail.id);
    return [anchorId, ...others];
}

/** Sideways drag, or downward one, that moves on or deselects the trail. */
const SWIPE_DISTANCE = 60;
/** Finger speed, in points per ms, that makes a flick of a short drag. */
const FLICK_VELOCITY = 0.4;

/**
 * Where a sideways drag of the preview, let go after `dx` points at speed
 * `vx`, moves on: the next trail (1), the previous one (-1), or none. A
 * flick goes the way the finger last moved, whatever the drag before it.
 */
export function swipeStep(dx: number, vx: number): 1 | -1 | null {
    if (Math.abs(vx) > FLICK_VELOCITY) return vx < 0 ? 1 : -1;
    if (Math.abs(dx) > SWIPE_DISTANCE) return dx < 0 ? 1 : -1;
    return null;
}

/**
 * Whether a downward drag of the preview, let go after `dy` points at speed
 * `vy`, deselects the trail: a flick down does, a flick back up doesn't.
 */
export function swipeDismisses(dy: number, vy: number): boolean {
    if (Math.abs(vy) > FLICK_VELOCITY) return vy > 0;
    return dy > SWIPE_DISTANCE;
}
