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

/** The hike of each account, kept on the phone. */
export interface HikeStorage {
    /**
     * The saved hike, null without one (or one that can't be read). A hike
     * that was running comes back paused, at the time it was last saved:
     * nothing was recorded since.
     */
    load(userId: string): Promise<HikeSession | null>;
    /**
     * Saves the hike. Its track is only written from `fromPoint` on: the
     * points before are already there.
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
    "ended",
] satisfies HikeStatus[];

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTime(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value);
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
    const elevation = isRecord(saved.elevation) ? saved.elevation : {};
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
        elevation: {
            averageM: measure(elevation.averageM),
            countedM: measure(elevation.countedM),
            gainM: measure(elevation.gainM),
            lossM: measure(elevation.lossM),
        },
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
        id: typeof value.id === "string" ? value.id : null,
        startedAt: isTime(value.startedAt) ? value.startedAt : null,
        endedAt: isTime(value.endedAt) ? value.endedAt : null,
        remindersMuted: session.remindersMuted === true,
        tracking: parseTracking(value.tracking, track),
    };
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
            return {
                ...session,
                status: "paused",
                elapsedBeforeMs: getElapsedMs(session, row.saved_at),
                runningSince: null,
            };
        },
        save: (userId, session, fromPoint) =>
            db.transaction(async (tx) => {
                const { track, trackTimes, ...tracking } = session.tracking;
                await tx.run(
                    `INSERT INTO hike (user_id, state, saved_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT (user_id) DO UPDATE SET
                        state = excluded.state, saved_at = excluded.saved_at`,
                    [
                        userId,
                        JSON.stringify({ ...session, tracking }),
                        Date.now(),
                    ],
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
            }),
    };
}
