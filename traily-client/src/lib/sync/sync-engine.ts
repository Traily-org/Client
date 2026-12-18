import { ApiError } from "@/lib/api/client";

import {
    backoffMs,
    classifySyncError,
    SyncCancelledError,
} from "./sync-errors";
import type {
    NewSyncAction,
    SyncAction,
    SyncContext,
    SyncHandler,
    SyncStatus,
    SyncStore,
} from "./types";

export interface SyncEngine {
    /** Tells how to send a kind of action. Without one, they wait. */
    registerHandler(kind: string, handler: SyncHandler): void;
    /**
     * Keeps an action, then sends it as soon as possible. Resolves once kept,
     * to false when nobody is signed in: nothing is kept then.
     */
    enqueue(action: NewSyncAction): Promise<boolean>;
    /**
     * Sends what can be: network back, app in front, account signed in.
     * Resolves once done, never rejects.
     */
    wake(): Promise<void>;
    /** Asked by the user: refused and delayed actions go again now. */
    retryNow(): Promise<void>;
    subscribe(listener: () => void): () => void;
    /** Same object until the counts change. */
    getStatus(): SyncStatus;
}

export interface SyncEngineOptions {
    store: SyncStore;
    getUserId: () => string | null;
    random?: () => number;
}

/** `lastError` of an action left by a network cut. */
const NETWORK_ERROR = "network";

/** How a send ends: go on with the next action, or stop there. */
type SendOutcome = "next" | "network" | "session";

function describeError(error: unknown): string {
    if (error instanceof ApiError) return `${error.status} ${error.code}`;
    return error instanceof Error ? error.message : String(error);
}

function logFailure(error: unknown) {
    if (__DEV__) console.log(`[sync] stopped: ${describeError(error)}`);
}

/**
 * Queue of actions to send to the server, oldest first, one at a time. An
 * action leaves the queue only once sent, so closing the app at any point
 * loses nothing.
 */
export function createSyncEngine({
    store,
    getUserId,
    random = Math.random,
}: SyncEngineOptions): SyncEngine {
    const handlers = new Map<string, SyncHandler>();
    const listeners = new Set<() => void>();
    let status: SyncStatus = { pending: 0, failed: 0 };
    let running: Promise<void> | null = null;
    let runAgain = false;
    // Woken: the actions left by a network cut don't wait for their delay.
    let woken = false;
    let networkFailures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function publish(actions: SyncAction[]) {
        const failed = actions.filter((a) => a.status === "failed").length;
        const pending = actions.length - failed;
        if (pending === status.pending && failed === status.failed) return;
        status = { pending, failed };
        listeners.forEach((listener) => listener());
    }

    /** Counts again, without waiting for the send in progress. */
    async function refreshStatus(userId: string) {
        try {
            const actions = await store.list(userId);
            if (getUserId() === userId) publish(actions);
        } catch (error) {
            logFailure(error);
        }
    }

    function isSendable(action: SyncAction, actions: SyncAction[]): boolean {
        return (
            action.status === "pending" &&
            handlers.has(action.kind) &&
            !actions.some((other) => other.id === action.dependsOn)
        );
    }

    function runIn(delayMs: number) {
        clearTimeout(timer);
        timer = setTimeout(() => void run(), Math.max(delayMs, 0));
    }

    async function send(action: SyncAction): Promise<SendOutcome> {
        const isActive = () => getUserId() === action.userId;
        const context: SyncContext = {
            saveProgress: (progress) => store.update(action.id, { progress }),
            checkActive() {
                if (!isActive()) throw new SyncCancelledError();
            },
        };
        try {
            await handlers.get(action.kind)?.(action, context);
        } catch (error) {
            // Signed out meanwhile: the error says nothing about the action.
            if (error instanceof SyncCancelledError || !isActive()) {
                return "next";
            }
            return keepFailed(action, error);
        }
        networkFailures = 0;
        await store.remove(action.id);
        return "next";
    }

    async function keepFailed(
        action: SyncAction,
        error: unknown,
    ): Promise<SendOutcome> {
        const failure = classifySyncError(error);
        if (failure.kind === "session") return "session";
        if (failure.kind === "network") {
            networkFailures += 1;
            // Longer than the pause of the queue: the next action goes first,
            // so one that always times out doesn't hold the others.
            const delay = 2 * backoffMs(networkFailures, random);
            await store.update(action.id, {
                lastError: NETWORK_ERROR,
                nextAttemptAt: Date.now() + delay,
            });
            return "network";
        }
        networkFailures = 0;
        const attempts = action.attempts + 1;
        const lastError = describeError(error);
        if (failure.kind === "permanent") {
            await store.update(action.id, {
                attempts,
                lastError,
                status: "failed",
            });
        } else {
            const delay = failure.afterMs || backoffMs(attempts, random);
            await store.update(action.id, {
                attempts,
                lastError,
                nextAttemptAt: Date.now() + delay,
            });
        }
        return "next";
    }

    /** Sends every action that can be, each tried once. */
    async function pass() {
        const skipNetworkDelays = woken;
        woken = false;
        const tried = new Set<string>();
        for (;;) {
            const userId = getUserId();
            const actions = userId === null ? [] : await store.list(userId);
            publish(actions);

            const now = Date.now();
            const sendable = actions.filter((a) => isSendable(a, actions));
            const next = sendable.find(
                (action) =>
                    !tried.has(action.id) &&
                    (action.nextAttemptAt <= now ||
                        (skipNetworkDelays &&
                            action.lastError === NETWORK_ERROR)),
            );
            if (!next) {
                if (sendable.length > 0) {
                    const times = sendable.map((a) => a.nextAttemptAt);
                    runIn(Math.min(...times) - now);
                }
                return;
            }

            tried.add(next.id);
            const outcome = await send(next);
            if (outcome === "session") return;
            if (outcome === "network") {
                runIn(backoffMs(networkFailures, random));
                return;
            }
        }
    }

    async function loop() {
        while (runAgain) {
            runAgain = false;
            clearTimeout(timer);
            try {
                await pass();
            } catch (error) {
                // Storage failure: tried again at the next occasion.
                logFailure(error);
            }
        }
        running = null;
    }

    /** One pass at a time; asked during one, another follows. */
    function run(): Promise<void> {
        runAgain = true;
        running ??= loop();
        return running;
    }

    function wake(): Promise<void> {
        woken = true;
        networkFailures = 0;
        return run();
    }

    return {
        registerHandler(kind, handler) {
            handlers.set(kind, handler);
        },
        async enqueue({ id, kind, payload, dependsOn }) {
            const userId = getUserId();
            if (userId === null) return false;
            await store.add({
                id,
                userId,
                kind,
                payload,
                progress: null,
                dependsOn: dependsOn ?? null,
                status: "pending",
                attempts: 0,
                nextAttemptAt: 0,
                lastError: null,
                createdAt: Date.now(),
            });
            void run();
            await refreshStatus(userId);
            return true;
        },
        wake,
        async retryNow() {
            const userId = getUserId();
            if (userId === null) return;
            try {
                for (const { id } of await store.list(userId)) {
                    await store.update(id, {
                        status: "pending",
                        attempts: 0,
                        nextAttemptAt: 0,
                    });
                }
            } catch (error) {
                logFailure(error);
            }
            await refreshStatus(userId);
            await wake();
        },
        subscribe(listener) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        getStatus: () => status,
    };
}
