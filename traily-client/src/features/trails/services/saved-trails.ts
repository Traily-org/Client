import { getDatabase, type SqlDatabase } from "@/lib/db";

import { DIFFICULTY } from "../components/trail-difficulty";
import type { TrailDetails } from "../types";

const DIFFICULTIES: readonly unknown[] = Object.keys(DIFFICULTY);

/** Trails kept on the phone, the last picked ones. */
export const MAX_SAVED_TRAILS = 20;

/**
 * Trails picked for a hike, kept whole (route, points of interest, texts) so
 * that they still show without network. Read from memory, at any time: `load`
 * brings them there at launch. The photos themselves aren't kept.
 */
export interface SavedTrails {
    /** Never rejects. */
    load(): Promise<void>;
    /** In memory at once, then on the phone. Never rejects. */
    save(trail: TrailDetails): Promise<void>;
    get(id: string): TrailDetails | undefined;
}

/** Enough to draw the trail and its sheet, whatever version wrote it. */
function isTrailDetails(value: unknown): value is TrailDetails {
    if (typeof value !== "object" || value === null) return false;
    const trail = value as Partial<Record<keyof TrailDetails, unknown>>;
    return (
        typeof trail.id === "string" &&
        typeof trail.name === "string" &&
        DIFFICULTIES.includes(trail.difficulty) &&
        typeof trail.cover === "object" &&
        trail.cover !== null &&
        typeof trail.creator === "object" &&
        trail.creator !== null &&
        Array.isArray(trail.sketch) &&
        Array.isArray(trail.pointsOfInterest) &&
        Array.isArray(trail.route) &&
        trail.route.length >= 2
    );
}

function parseTrail(data: string): TrailDetails | null {
    try {
        const value: unknown = JSON.parse(data);
        return isTrailDetails(value) ? value : null;
    } catch {
        return null;
    }
}

function logFailure(action: string, error: unknown) {
    if (__DEV__) console.log(`[trails] not ${action}: ${String(error)}`);
}

export function createSavedTrails(
    getDb: () => Promise<SqlDatabase | null>,
): SavedTrails {
    const trails = new Map<string, TrailDetails>();
    return {
        async load() {
            try {
                const db = await getDb();
                const rows =
                    (await db?.all<{ data: string }>(
                        "SELECT data FROM saved_trails",
                    )) ?? [];
                for (const { data } of rows) {
                    const trail = parseTrail(data);
                    // One saved meanwhile is more recent.
                    if (trail && !trails.has(trail.id)) {
                        trails.set(trail.id, trail);
                    }
                }
            } catch (error) {
                logFailure("loaded", error);
            }
        },
        async save(trail) {
            trails.set(trail.id, trail);
            try {
                const db = await getDb();
                await db?.transaction(async (tx) => {
                    await tx.run(
                        `INSERT INTO saved_trails (id, data, saved_at)
                        VALUES (?, ?, ?)
                        ON CONFLICT (id) DO UPDATE SET
                            data = excluded.data, saved_at = excluded.saved_at`,
                        [trail.id, JSON.stringify(trail), Date.now()],
                    );
                    await tx.run(
                        `DELETE FROM saved_trails WHERE id NOT IN (
                            SELECT id FROM saved_trails
                            ORDER BY saved_at DESC LIMIT ?
                        )`,
                        [MAX_SAVED_TRAILS],
                    );
                });
            } catch (error) {
                logFailure("saved", error);
            }
        },
        get: (id) => trails.get(id),
    };
}

/** The app's saved trails. */
export const savedTrails = createSavedTrails(getDatabase);
