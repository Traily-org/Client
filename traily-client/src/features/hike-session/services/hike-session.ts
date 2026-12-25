import { createUuid } from "@/utils/uuid";

import type { HikeSession, HikeTrail, LngLat, LocationFix } from "../types";
import { getElapsedMs } from "./hike-metrics";
import { addFix, NO_TRACKING, startStretch } from "./hike-tracking";

// Current hike, shared by the map overlay and the hike controls. Saved on the
// phone as it goes by hike-persistence, which brings it back at launch.
const IDLE: HikeSession = {
    id: null,
    startedAt: null,
    endedAt: null,
    trail: null,
    status: "idle",
    elapsedBeforeMs: 0,
    runningSince: null,
    tracking: NO_TRACKING,
    remindersMuted: false,
};

let session = IDLE;
const listeners = new Set<() => void>();

function update(next: HikeSession) {
    session = next;
    listeners.forEach((listener) => listener());
}

export function subscribeHikeSession(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function getHikeSession(): HikeSession {
    return session;
}

/** Picks the trail the next hike follows. Ignored once the hike started. */
export function selectHikeTrail(trail: HikeTrail) {
    if (session.status !== "idle") return;
    const { id, name, distanceKm, elevationGainM } = trail;
    update({ ...session, trail: { id, name, distanceKm, elevationGainM } });
}

export function clearHikeTrail() {
    if (session.status !== "idle") return;
    update({ ...session, trail: null });
}

/** Starts the hike on the picked trail. Ignored without one. */
export function startHike(now = Date.now()) {
    if (session.status !== "idle" || !session.trail) return;
    update({
        ...session,
        id: createUuid(),
        startedAt: now,
        endedAt: null,
        status: "running",
        elapsedBeforeMs: 0,
        runningSince: now,
        tracking: NO_TRACKING,
        remindersMuted: false,
    });
}

/**
 * Adds a GPS fix to the hike, matched against the trail's `route`. Ignored
 * unless the hike runs: no track while paused.
 */
export function recordFix(fix: LocationFix, route: LngLat[]) {
    if (session.status !== "running") return;
    const tracking = addFix(session.tracking, fix, route);
    if (tracking === session.tracking) return;
    // Back on the trail: the next detour reminds again.
    const remindersMuted = session.remindersMuted && tracking.offTrail;
    update({ ...session, tracking, remindersMuted });
}

/**
 * Turns off the reminders of the current detour, until the walker is back
 * on the trail. Ignored on the trail.
 */
export function muteOffTrailReminders() {
    if (session.status === "idle" || !session.tracking.offTrail) return;
    update({ ...session, remindersMuted: true });
}

export function pauseHike(now = Date.now()) {
    if (session.status !== "running") return;
    update({
        ...session,
        status: "paused",
        elapsedBeforeMs: getElapsedMs(session, now),
        runningSince: null,
    });
}

export function resumeHike(now = Date.now()) {
    if (session.status !== "paused") return;
    update({
        ...session,
        status: "running",
        runningSince: now,
        tracking: startStretch(session.tracking),
    });
}

/**
 * Ends the hike. It stays there, saved on the phone, until the walker keeps it
 * or not from its summary: `discardHike` then makes room for the next one.
 */
export function endHike(now = Date.now()) {
    if (session.status !== "running" && session.status !== "paused") return;
    const elapsedMs = getElapsedMs(session, now);
    // A hike saved by an older version of the app has no id nor start.
    const startedAt = session.startedAt ?? now - elapsedMs;
    update({
        ...session,
        id: session.id ?? createUuid(),
        startedAt,
        // The phone's clock may have been set back meanwhile.
        endedAt: Math.max(now, startedAt),
        status: "ended",
        elapsedBeforeMs: elapsedMs,
        runningSince: null,
    });
}

/** Forgets the hike: queued for the server, deleted, or another account's. */
export function discardHike() {
    update(IDLE);
}

/**
 * Puts a saved hike back at launch. A trail picked meanwhile stays, unless the
 * saved hike was in progress: that one can't be made again.
 */
export function restoreHike(saved: HikeSession) {
    if (session.trail && saved.status === "idle") return;
    update(saved);
}
