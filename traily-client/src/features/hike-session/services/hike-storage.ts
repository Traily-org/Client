import type { SqlDatabase } from "@/lib/db";

import type {
    HikeSession,
    HikeStatus,
    HikeTracking,
    HikeTrail,
    LngLat,
    LocationFix,
} from "../types";
import { getElapsedMs } from "./hike-metrics";
import { NO_TRACKING } from "./hike-tracking";

/**
 * A running hike whose last position came in within this time is still being
 * recorded, by the phone alone if the app was closed.
 */
export const STILL_RECORDED_MS = 2 * 60_000;

/** The hike of each account, kept on the phone. */
export interface HikeStorage {
    /**
     * The saved hike, null without one (or one that can't be read). A hike
     * that was running still is if the phone recorded it until now without
     * the app. Otherwise it comes back paused, at the last position received
     * or the last save: nothing was recorded since.
     */
    load(userId: string): Promise<HikeSession | null>;
    /**
     * Keeps fixes received while the app is closed for the running hike, for
     * `loadFixes`. False when no hike is running.
     */
    appendFixes(fixes: LocationFix[]): Promise<boolean>;
    /** The fixes the saved hike doesn't count yet, oldest first. */
    loadFixes(userId: string): Promise<LocationFix[]>;
    /**
     * Saves the hike. Its track is only written from `fromPoint` on: the
     * points before are already there. Drops the fixes kept aside that it
     * counts by now, all of them unless it runs.
     */
    save(
        userId: string,
        session: HikeSession,
        fromPoint: number,
    ): Promise<void>;
    clear(userId: string): Promise<void>;
}

const STATUSES: readonly unknown[] = [
    "idle",
    "running",
    "paused",
] satisfies HikeStatus[];

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTrail(value: unknown): value is HikeTrail {
    return (
        isRecord(value) &&
        typeof value.id === "string" &&
        typeof value.name === "string" &&
        typeof value.distanceKm === "number" &&
        typeof value.elevationGainM === "number"
    );
}

function isLngLat(value: unknown): value is LngLat {
    return (
        Array.isArray(value) &&
        value.length === 2 &&
        value.every((part) => Number.isFinite(part))
    );
}

function isFix(value: unknown): value is LocationFix {
    return (
        isRecord(value) &&
        isLngLat(value.lngLat) &&
        Number.isFinite(value.accuracyM) &&
        Number.isFinite(value.timestamp)
    );
}

/** Point indexes, growing, as `segmentStarts` keeps them. */
function isIndexes(value: unknown): value is number[] {
    return (
        Array.isArray(value) &&
        value.every((index) => Number.isInteger(index) && index >= 0)
    );
}

/** The track, kept point by point in its own table. */
type SavedTrack = Pick<HikeTracking, "track" | "trackTimes">;

/** Each field as saved, or its start value when it can't be used. */
function parseTracking(value: unknown, track: SavedTrack): HikeTracking {
    const saved = isRecord(value) ? value : {};
    const number = (field: unknown) =>
        typeof field === "number" && Number.isFinite(field) ? field : 0;
    const measure = (field: unknown) =>
        typeof field === "number" && Number.isFinite(field) ? field : null;
    return {
        ...NO_TRACKING,
        ...saved,
        ...track,
        lastFix: isFix(saved.lastFix) ? saved.lastFix : null,
        distanceM: number(saved.distanceM),
        progressM: number(saved.progressM),
        routeLengthM: number(saved.routeLengthM),
        offTrail: saved.offTrail === true,
        distanceToRouteM: number(saved.distanceToRouteM),
        rejoinPoint: isLngLat(saved.rejoinPoint) ? saved.rejoinPoint : null,
        offTrailSince:
            typeof saved.offTrailSince === "number"
                ? saved.offTrailSince
                : null,
        streak: number(saved.streak),
        position: isLngLat(saved.position) ? saved.position : null,
        heading: number(saved.heading),
        segmentStarts: isIndexes(saved.segmentStarts)
            ? saved.segmentStarts
            : [],
        altitudeM: measure(saved.altitudeM),
        speedMps: measure(saved.speedMps),
    };
}

/**
 * Reads a saved session, whatever the version of the app that wrote it:
 * missing fields get their default, unknown ones are kept.
 */
function parseSession(state: string, track: SavedTrack): HikeSession | null {
    let value: unknown;
    try {
        value = JSON.parse(state);
    } catch {
        return null;
    }
    if (
        !isRecord(value) ||
        !STATUSES.includes(value.status) ||
        !isTrail(value.trail) ||
        typeof value.elapsedBeforeMs !== "number" ||
        !(value.runningSince === null || typeof value.runningSince === "number")
    ) {
        return null;
    }
    const session = value as unknown as HikeSession;
    return {
        ...session,
        remindersMuted: session.remindersMuted === true,
        tracking: parseTracking(value.tracking, track),
    };
}

/** The session as saved: its track is kept apart, point by point. */
function serialize(session: HikeSession): string {
    const { track: _track, trackTimes: _times, ...tracking } = session.tracking;
    return JSON.stringify({ ...session, tracking });
}

export function createHikeStorage(db: SqlDatabase): HikeStorage {
    return {
        async load(userId) {
            const [row] = await db.all<{ state: string; saved_at: number }>(
                "SELECT state, saved_at FROM hike WHERE user_id = ?",
                [userId],
            );
            if (!row) return null;
            const points = await db.all<{
                lng: number;
                lat: number;
                recorded_at: number;
            }>(
                `SELECT lng, lat, recorded_at FROM hike_points
                WHERE user_id = ? ORDER BY seq`,
                [userId],
            );
            const session = parseSession(row.state, {
                track: points.map(({ lng, lat }): LngLat => [lng, lat]),
                trackTimes: points.map((point) => point.recorded_at),
            });
            if (session?.status !== "running") return session;
            const [received] = await db.all<{ last: number | null }>(
                "SELECT MAX(received_at) AS last FROM hike_fixes WHERE user_id = ?",
                [userId],
            );
            const last = received?.last ?? 0;
            if (Date.now() - last <= STILL_RECORDED_MS) return session;
            const paused: HikeSession = {
                ...session,
                status: "paused",
                elapsedBeforeMs: getElapsedMs(
                    session,
                    Math.max(row.saved_at, last),
                ),
                runningSince: null,
            };
            // Known as paused from now on: a GPS left on adds nothing to it.
            await db.run("UPDATE hike SET state = ? WHERE user_id = ?", [
                serialize(paused),
                userId,
            ]);
            return paused;
        },
        async appendFixes(fixes) {
            const [running] = await db.all<{ user_id: string }>(
                `SELECT user_id FROM hike
                WHERE json_extract(state, '$.status') = 'running'
                ORDER BY saved_at DESC LIMIT 1`,
            );
            if (!running) return false;
            await db.transaction(async (tx) => {
                for (const fix of fixes) {
                    const [lng, lat] = fix.lngLat;
                    await tx.run(
                        `INSERT INTO hike_fixes (
                            user_id, lng, lat, accuracy, altitude, speed,
                            recorded_at, received_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                        [
                            running.user_id,
                            lng,
                            lat,
                            fix.accuracyM,
                            fix.altitudeM ?? null,
                            fix.speedMps ?? null,
                            fix.timestamp,
                            Date.now(),
                        ],
                    );
                }
            });
            return true;
        },
        async loadFixes(userId) {
            const rows = await db.all<{
                lng: number;
                lat: number;
                accuracy: number;
                altitude: number | null;
                speed: number | null;
                recorded_at: number;
            }>(
                `SELECT lng, lat, accuracy, altitude, speed, recorded_at
                FROM hike_fixes WHERE user_id = ? ORDER BY seq`,
                [userId],
            );
            return rows.map((row) => ({
                lngLat: [row.lng, row.lat],
                accuracyM: row.accuracy,
                timestamp: row.recorded_at,
                altitudeM: row.altitude,
                speedMps: row.speed,
            }));
        },
        save: (userId, session, fromPoint) =>
            db.transaction(async (tx) => {
                const { track, trackTimes, lastFix } = session.tracking;
                await tx.run(
                    `INSERT INTO hike (user_id, state, saved_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT (user_id) DO UPDATE SET
                        state = excluded.state, saved_at = excluded.saved_at`,
                    [userId, serialize(session), Date.now()],
                );
                const counted =
                    session.status === "running" && lastFix
                        ? lastFix.timestamp
                        : null;
                await tx.run(
                    `DELETE FROM hike_fixes
                    WHERE user_id = ? AND recorded_at <= COALESCE(?, recorded_at)`,
                    [userId, counted],
                );
                await tx.run(
                    "DELETE FROM hike_points WHERE user_id = ? AND seq >= ?",
                    [userId, fromPoint],
                );
                for (let seq = fromPoint; seq < track.length; seq++) {
                    const [lng, lat] = track[seq];
                    await tx.run(
                        `INSERT INTO hike_points
                            (user_id, seq, lng, lat, recorded_at)
                        VALUES (?, ?, ?, ?, ?)`,
                        [userId, seq, lng, lat, Math.round(trackTimes[seq])],
                    );
                }
            }),
        clear: (userId) =>
            db.transaction(async (tx) => {
                await tx.run("DELETE FROM hike WHERE user_id = ?", [userId]);
                await tx.run("DELETE FROM hike_points WHERE user_id = ?", [
                    userId,
                ]);
                await tx.run("DELETE FROM hike_fixes WHERE user_id = ?", [
                    userId,
                ]);
            }),
    };
}
