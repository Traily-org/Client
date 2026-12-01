import { ApiError } from "@/lib/api/client";
import type { SessionTokenStore } from "@/lib/api/session-tokens";
import type { UserCache } from "@/lib/secure-storage";
import {
    setAnonymous,
    setAuthenticated,
    useSessionStore,
} from "@/store/session";

import type {
    AuthApi,
    AuthResult,
    LoginInput,
    RegisterInput,
    User,
} from "./types";

export interface SessionService {
    /** Restores the session from stored tokens; call once at startup. */
    hydrate(): Promise<void>;
    /**
     * Checks a session restored offline with the server, once it is
     * reachable again. Does nothing when there is nothing to check.
     */
    revalidate(): Promise<void>;
    login(input: LoginInput): Promise<void>;
    register(input: RegisterInput): Promise<void>;
    logout(): Promise<void>;
}

/** The server refused the session itself, not just failed to answer. */
function isSessionRefused(err: unknown): boolean {
    return (
        err instanceof ApiError &&
        (err.status === 401 || err.code === "ACCOUNT_BANNED")
    );
}

// The kept user only helps offline: a storage failure on it must never block
// signing in or out, nor leave the app on the splash.
function bestEffort(cache: UserCache): UserCache {
    return {
        get: () => cache.get().catch(() => null),
        set: (user) => cache.set(user).catch(() => {}),
        clear: () => cache.clear().catch(() => {}),
    };
}

/**
 * Longest wait on the splash for the server to confirm the session. Past it,
 * the app opens with the last user and the check ends in the background. The
 * check is not aborted: a refresh cut short after the server rotated the
 * refresh token would keep the old one, whose reuse revokes every session.
 */
const STARTUP_CHECK_WAIT_MS = 5_000;

export interface SessionOptions {
    startupCheckWaitMs?: number;
}

/** How `pending` ends: settled or failed within `ms`, or still running. */
function settleWithin(pending: Promise<void>, ms: number) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<"late">((resolve) => {
        timer = setTimeout(() => resolve("late"), ms);
    });
    return Promise.race([
        pending.then(
            () => "settled" as const,
            () => "failed" as const,
        ),
        late,
    ]).finally(() => clearTimeout(timer));
}

export function createSessionService(
    api: AuthApi,
    tokens: SessionTokenStore,
    userCache: UserCache,
    { startupCheckWaitMs = STARTUP_CHECK_WAIT_MS }: SessionOptions = {},
): SessionService {
    const users = bestEffort(userCache);
    // Tokens kept but not confirmed by the server (offline at startup).
    let unchecked = false;
    let checking: Promise<void> | null = null;

    async function start(result: AuthResult) {
        unchecked = false;
        await tokens.set({
            accessToken: result.accessToken,
            refreshToken: result.refreshToken,
        });
        await users.set(result.user);
        setAuthenticated(result.user);
    }

    async function signOutLocally() {
        unchecked = false;
        try {
            await tokens.clear();
        } finally {
            await users.clear();
            setAnonymous();
        }
    }

    // Asks the server who the user is. Refused: signed out. No answer: the
    // session stays as it is, to check again later. The answer only applies
    // to the session it was asked for: a sign out or sign in while waiting
    // (a check runs in the background) makes it stale, and it is dropped.
    async function check() {
        const generation = tokens.generation();
        let user: User;
        try {
            user = await api.me();
        } catch (err) {
            if (!isSessionRefused(err)) throw err;
            await tokens.runIfCurrent(generation, async (tx) => {
                try {
                    await tx.clear();
                } finally {
                    await users.clear();
                    setAnonymous();
                }
            });
            unchecked = false;
            return;
        }
        await tokens.runIfCurrent(generation, async () => {
            await users.set(user);
            setAuthenticated(user);
        });
        // Applied or dropped, nothing is left to check: either this answer
        // settled the session, or that session is gone (signed in, signed
        // out, or ended by the API client).
        unchecked = false;
    }

    // One check at a time: later calls wait for the one in flight.
    function track(pending: Promise<void>): Promise<void> {
        checking = pending
            .catch(() => {
                // Still unreachable: keep the session, check next time.
            })
            .finally(() => {
                checking = null;
            });
        return checking;
    }

    async function restore() {
        if (!(await tokens.get())) {
            await users.clear();
            return setAnonymous();
        }
        const generation = tokens.generation();
        const pending = check();
        const outcome = await settleWithin(pending, startupCheckWaitMs);
        if (outcome === "settled") return;
        // Offline, timeout, server error, or just slow: the tokens may still
        // be valid. Restore the last user so the app (offline maps, hike in
        // progress) stays usable. A slow check goes on in the background and
        // settles the session when it ends; otherwise, check again online.
        if (outcome === "late") track(pending);
        await tokens.runIfCurrent(generation, async () => {
            // The background check may have settled the session already.
            if (useSessionStore.getState().status !== "loading") return;
            unchecked = true;
            const cached = await users.get();
            if (cached) setAuthenticated(cached);
            else setAnonymous();
        });
    }

    return {
        async hydrate() {
            try {
                await restore();
            } catch {
                // Unexpected storage failure: handled just below.
            }
            // Never leave the app loading, which would keep an empty screen
            // once the splash hides. Also covers a restore skipped without
            // error, when the session ended meanwhile.
            if (useSessionStore.getState().status === "loading") {
                setAnonymous();
            }
        },
        revalidate() {
            if (!unchecked) return Promise.resolve();
            return checking ?? track(check());
        },
        async login(input) {
            await start(
                await api.login({ ...input, email: input.email.trim() }),
            );
        },
        async register(input) {
            await start(
                await api.register({
                    ...input,
                    email: input.email.trim(),
                    name: input.name.trim(),
                }),
            );
        },
        async logout() {
            const stored = await tokens.get();
            await signOutLocally();
            // Best effort: offline logout still signs out locally.
            if (stored) await api.logout(stored.refreshToken).catch(() => {});
        },
    };
}
