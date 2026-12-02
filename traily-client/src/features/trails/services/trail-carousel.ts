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
