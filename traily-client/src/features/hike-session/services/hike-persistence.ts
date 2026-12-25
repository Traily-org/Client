import { getDatabase } from "@/lib/db";

import type { HikeSession } from "../types";
import {
    discardHike,
    getHikeSession,
    restoreHike,
    subscribeHikeSession,
} from "./hike-session";
import { createHikeStorage, type HikeStorage } from "./hike-storage";

/**
 * Longest time without saving a running hike. A walker standing still, or
 * without a usable fix, adds no point to the track, but their time counts.
 */
export const SAVE_INTERVAL_MS = 30_000;

export interface HikePersistence {
    /** Resolves once the saved hike is back, if any. Never rejects. */
    ready: Promise<void>;
    /** Stops saving, and resolves once the last state is written. */
    stop(): Promise<void>;
}

async function openStorage(): Promise<HikeStorage | null> {
    const db = await getDatabase();
    return db && createHikeStorage(db);
}

function logFailure(action: string, error: unknown) {
    if (__DEV__) console.log(`[hike] not ${action}: ${String(error)}`);
}

/** Whose hike is in memory, and whether their saved one was read already. */
let owner: { userId: string; restored: boolean } | null = null;

/**
 * Brings back the hike an account had when the app closed, then saves it as it
 * goes: when its trail or state changes, at each new point of the track, and
 * at least every 30 s while it runs. Without a database, the hike stays
 * in memory.
 *
 * The hike of another account leaves the memory at once. The saved one comes
 * back after `trailsLoaded`, which must not reject: it shows its trail. A hike
 * in progress then replaces a trail picked or started meanwhile, which would
 * otherwise be saved over it.
 */
export function startHikePersistence(
    userId: string,
    trailsLoaded: Promise<void>,
    getStorage: () => Promise<HikeStorage | null> = openStorage,
): HikePersistence {
    // Someone else's hike, safe in the database under their account.
    if (owner && owner.userId !== userId) discardHike();
    // The same account signed in again: its hike in memory is the latest.
    const kept =
        owner?.userId === userId &&
        owner.restored &&
        getHikeSession().trail !== null;
    const current = { userId, restored: kept };
    owner = current;

    let storage: HikeStorage | null = null;
    /** What the database holds, null for no hike. */
    let saved: HikeSession | null = null;
    /** Nothing was saved for `SAVE_INTERVAL_MS`. */
    let overdue = false;
    /** State when it stopped: what follows is not this account's. */
    let last: HikeSession | null = null;
    let writing: Promise<void> | null = null;
    let unsubscribe = () => {};
    let timer: ReturnType<typeof setInterval> | undefined;

    function needsSave(session: HikeSession): boolean {
        if (!saved) return session.trail !== null;
        return (
            session.trail !== saved.trail ||
            session.status !== saved.status ||
            session.remindersMuted !== saved.remindersMuted ||
            session.tracking.track !== saved.tracking.track ||
            (session.status === "running" && overdue)
        );
    }

    /** Counts the interval again, from now. */
    function restartTimer() {
        overdue = false;
        clearInterval(timer);
        if (last) return;
        timer = setInterval(() => {
            overdue = true;
            onChange();
        }, SAVE_INTERVAL_MS);
    }

    async function save(target: HikeStorage, session: HikeSession) {
        if (!session.trail) {
            await target.clear(userId);
            saved = null;
            return;
        }
        // A track only grows: the same first point means the same track.
        const before = saved?.tracking.track ?? [];
        const sameTrack = before[0] === session.tracking.track[0];
        // From the state saved, not from the end of the write.
        restartTimer();
        await target.save(userId, session, sameTrack ? before.length : 0);
        saved = session;
    }

    // One write at a time, each with the latest state.
    async function write(target: HikeStorage) {
        try {
            for (;;) {
                const session = last ?? getHikeSession();
                if (!needsSave(session)) break;
                await save(target, session);
            }
        } catch (error) {
            // The next change saves what is missing.
            logFailure("saved", error);
        }
        writing = null;
    }

    function onChange() {
        if (storage && needsSave(getHikeSession())) writing ??= write(storage);
    }

    async function restore() {
        await trailsLoaded;
        try {
            storage = await getStorage();
            saved = (await storage?.load(userId)) ?? null;
        } catch (error) {
            logFailure("restored", error);
        }
        if (last) return;
        if (saved && !kept) restoreHike(saved);
        current.restored = true;
        unsubscribe = subscribeHikeSession(onChange);
        restartTimer();
        onChange();
    }

    const ready = restore();
    return {
        ready,
        async stop() {
            last ??= getHikeSession();
            unsubscribe();
            clearInterval(timer);
            await ready;
            await writing;
        },
    };
}
