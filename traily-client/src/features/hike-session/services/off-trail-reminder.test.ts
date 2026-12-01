import { describe, expect, it } from "vitest";

import { NO_TRACKING } from "./hike-tracking";
import {
    getReminderDueAt,
    LONG_DETOUR_M,
    LONG_DETOUR_MS,
    REMINDER_INTERVAL_MS,
} from "./off-trail-reminder";
import type { HikeTracking } from "../types";

/** Off the trail since 0, `distance` meters away at `now`. */
function detour(now: number, distance = 50): HikeTracking {
    return {
        ...NO_TRACKING,
        offTrail: true,
        offTrailSince: 0,
        distanceToRouteM: distance,
        lastFix: { lngLat: [6, 45], accuracyM: 5, timestamp: now },
    };
}

describe("off-trail reminder", () => {
    it("waits for the detour to get long", () => {
        expect(getReminderDueAt(detour(60_000), null)).toBeNull();
        expect(getReminderDueAt(detour(LONG_DETOUR_MS), null)).toBe(
            LONG_DETOUR_MS,
        );
    });

    it("reminds at once far from the route", () => {
        expect(getReminderDueAt(detour(10_000, LONG_DETOUR_M + 1), null)).toBe(
            10_000,
        );
    });

    it("reminds again after the interval only", () => {
        const first = LONG_DETOUR_MS;
        const soon = detour(first + REMINDER_INTERVAL_MS - 1000);
        expect(getReminderDueAt(soon, first)).toBeNull();
        const later = detour(first + REMINDER_INTERVAL_MS);
        expect(getReminderDueAt(later, first)).toBe(
            first + REMINDER_INTERVAL_MS,
        );
    });

    it("never reminds on the trail", () => {
        const onTrail = { ...detour(LONG_DETOUR_MS * 2), offTrail: false };
        expect(getReminderDueAt(onTrail, null)).toBeNull();
    });
});
