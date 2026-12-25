import { apiClient } from "@/lib/api";
import { ApiError } from "@/lib/api/client";
import {
    type NewSyncAction,
    PermanentSyncError,
    syncEngine,
    type SyncHandler,
} from "@/lib/sync";

import { getHikeSession, subscribeHikeSession } from "./hike-session";
import {
    type HikeFinishBody,
    type HikeReview,
    type HikeStartBody,
    type HikeSummary,
    toFinishBody,
    toStartBody,
} from "./hike-summary";

/** The start and the end of a hike are sent the same way. */
const SAVE_KIND = "hike-save";
const DELETE_KIND = "hike-delete";

interface SavePayload {
    hikeId: string;
    body: HikeStartBody | HikeFinishBody;
}

interface HikeQueue {
    enqueue(action: NewSyncAction): Promise<boolean>;
}

/** What needs the hike to exist on the server first depends on this action. */
export function startActionId(hikeId: string): string {
    return `${hikeId}:start`;
}

function readHikeId(payload: unknown): string {
    const { hikeId } = (payload ?? {}) as Partial<SavePayload>;
    if (typeof hikeId !== "string") {
        throw new PermanentSyncError("hike action without a hike");
    }
    return hikeId;
}

/** Can run again: the server knows the hike by its id. */
export const sendHike: SyncHandler = async (action, { checkActive }) => {
    const hikeId = readHikeId(action.payload);
    checkActive();
    await apiClient.request(`/trail-sessions/${hikeId}`, {
        method: "PUT",
        body: (action.payload as SavePayload).body,
    });
};

export const deleteHike: SyncHandler = async (action, { checkActive }) => {
    const hikeId = readHikeId(action.payload);
    checkActive();
    try {
        await apiClient.request(`/trail-sessions/${hikeId}`, {
            method: "DELETE",
        });
    } catch (error) {
        // Already deleted, or never sent.
        if (!(error instanceof ApiError && error.status === 404)) throw error;
    }
};

export function registerHikeHandlers(
    engine: Pick<typeof syncEngine, "registerHandler"> = syncEngine,
) {
    engine.registerHandler(SAVE_KIND, sendHike);
    engine.registerHandler(DELETE_KIND, deleteHike);
}

/**
 * Queues each hike as it starts, before any photo taken during it. One brought
 * back at launch is queued again, in case the app closed before it was: the
 * server ignores what it already has. Returns how to stop.
 */
export function watchHikeStarts(queue: HikeQueue = syncEngine): () => void {
    let queued: string | null = null;
    function onChange() {
        const { id, trail, startedAt, status } = getHikeSession();
        if (!id || !trail || startedAt === null) return;
        // Ended: its end is enough, and a deleted one must not come back.
        if (id === queued || status === "ended") return;
        queued = id;
        const payload: SavePayload = {
            hikeId: id,
            body: toStartBody(trail, startedAt),
        };
        queue
            .enqueue({ id: startActionId(id), kind: SAVE_KIND, payload })
            .catch((error: unknown) => {
                // The end of the hike creates it all the same.
                if (__DEV__) console.log(`[hike] not queued: ${String(error)}`);
            });
    }
    onChange();
    return subscribeHikeSession(onChange);
}

/** Queues the whole hike. Resolves to false when nobody is signed in. */
export function queueFinishedHike(
    hike: HikeSummary,
    review: HikeReview,
    queue: HikeQueue = syncEngine,
): Promise<boolean> {
    const payload: SavePayload = {
        hikeId: hike.id,
        body: toFinishBody(hike, review),
    };
    // Doesn't wait for the start: the server takes the end alone, and a start
    // that comes after it changes nothing.
    return queue.enqueue({ id: `${hike.id}:finish`, kind: SAVE_KIND, payload });
}

/** Queues the deletion of a hike the walker doesn't want to keep. */
export function queueHikeDeletion(
    hikeId: string,
    queue: HikeQueue = syncEngine,
): Promise<boolean> {
    return queue.enqueue({
        id: `${hikeId}:delete`,
        kind: DELETE_KIND,
        payload: { hikeId },
        // Sent before, the start would then create the hike again.
        dependsOn: startActionId(hikeId),
    });
}
