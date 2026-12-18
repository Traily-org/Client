/** Something to send to the server, kept until it went through. */
export interface SyncAction {
    /** Chosen by the app: adding the same id twice keeps one action. */
    id: string;
    /** Account the action belongs to: it never goes through another one. */
    userId: string;
    /** Tells which handler sends it. */
    kind: string;
    /** What the handler needs, as JSON. */
    payload: unknown;
    /** Last progress the handler saved, null before. */
    progress: unknown;
    /** Action to send first, null for none. */
    dependsOn: string | null;
    /** `failed`: refused by the server, waits for the user to try again. */
    status: "pending" | "failed";
    /** Failures in a row, network cuts excluded. */
    attempts: number;
    /** Not sent before this time (epoch ms). */
    nextAttemptAt: number;
    lastError: string | null;
    createdAt: number;
}

export type SyncActionPatch = Partial<
    Pick<
        SyncAction,
        "progress" | "status" | "attempts" | "nextAttemptAt" | "lastError"
    >
>;

/** Where the actions wait: the phone's database, or memory without one. */
export interface SyncStore {
    /** Ignored when an action already has this id. */
    add(action: SyncAction): Promise<void>;
    /** Actions of an account, oldest first. */
    list(userId: string): Promise<SyncAction[]>;
    update(id: string, patch: SyncActionPatch): Promise<void>;
    remove(id: string): Promise<void>;
}

export interface SyncContext {
    /**
     * Keeps how far the send went, across restarts: the next attempt finds it
     * in `action.progress`.
     */
    saveProgress(progress: unknown): Promise<void>;
    /**
     * Throws once the action's account is no longer the signed-in one. Call
     * it before each request, which would otherwise go to another account.
     */
    checkActive(): void;
}

/**
 * Sends an action: resolves once the server has it, throws otherwise. May run
 * again for an action the server already has (its answer got lost): it must
 * not create it twice.
 */
export type SyncHandler = (
    action: SyncAction,
    context: SyncContext,
) => Promise<void>;

export interface NewSyncAction {
    id: string;
    kind: string;
    payload: unknown;
    dependsOn?: string;
}

/** Actions left for the signed-in user. */
export interface SyncStatus {
    pending: number;
    failed: number;
}
