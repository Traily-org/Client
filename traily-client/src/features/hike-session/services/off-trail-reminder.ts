import type { HikeTracking } from "../types";

/** A detour is long past this time off the trail, in ms. */
export const LONG_DETOUR_MS = 5 * 60_000;
/** Or past this distance from the route, in meters. */
export const LONG_DETOUR_M = 200;
/** Time between two reminders of a long detour, in ms. */
export const REMINDER_INTERVAL_MS = 5 * 60_000;

/**
 * Fix time at which a long detour calls for a reminder: as soon as it
 * gets long, then every `REMINDER_INTERVAL_MS`. Null when none is due.
 * `lastReminderAt` is the previous reminder of this detour, if any.
 */
export function getReminderDueAt(
    tracking: HikeTracking,
    lastReminderAt: number | null,
): number | null {
    const since = tracking.offTrailSince;
    const now = tracking.lastFix?.timestamp;
    if (!tracking.offTrail || since === null || now === undefined) {
        return null;
    }
    const long =
        tracking.distanceToRouteM > LONG_DETOUR_M ||
        now - since >= LONG_DETOUR_MS;
    if (!long) return null;
    if (
        lastReminderAt !== null &&
        now - lastReminderAt < REMINDER_INTERVAL_MS
    ) {
        return null;
    }
    return now;
}
