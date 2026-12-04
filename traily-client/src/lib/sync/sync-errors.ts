import { ApiError } from "@/lib/api/client";

/** Thrown by a handler when trying again cannot help. */
export class PermanentSyncError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "PermanentSyncError";
    }
}

/** Another account signed in during the send. */
export class SyncCancelledError extends Error {
    constructor() {
        super("the action's account is no longer signed in");
        this.name = "SyncCancelledError";
    }
}

/** What a failed send means for the queue (see doc/offline-sync.md). */
export type SyncFailure =
    /** No answer: the others would fail too. */
    | { kind: "network" }
    /** Nothing goes through until a valid session. */
    | { kind: "session" }
    /** Refused: waits for the user to try again. */
    | { kind: "permanent" }
    /** Tried again later; `afterMs` when the server asks for a delay. */
    | { kind: "retry"; afterMs: number | null };

export function classifySyncError(error: unknown): SyncFailure {
    if (error instanceof PermanentSyncError) return { kind: "permanent" };
    if (!(error instanceof ApiError)) return { kind: "retry", afterMs: null };
    const { status, code, retryAfterMs } = error;
    if (status === 0) return { kind: "network" };
    if (status === 401 || code === "ACCOUNT_BANNED") return { kind: "session" };
    const refused = status >= 400 && status < 500;
    if (refused && status !== 408 && status !== 429) {
        return { kind: "permanent" };
    }
    return { kind: "retry", afterMs: retryAfterMs };
}

const FIRST_DELAY_MS = 2_000;
const MAX_DELAY_MS = 5 * 60_000;

/**
 * Delay after `attempts` failures in a row: twice as long each time, up to
 * 5 minutes, minus a random part so that phones don't all come back at once.
 */
export function backoffMs(
    attempts: number,
    random: () => number = Math.random,
): number {
    const delay = Math.min(FIRST_DELAY_MS * 2 ** (attempts - 1), MAX_DELAY_MS);
    return delay * (0.8 + 0.2 * random());
}
