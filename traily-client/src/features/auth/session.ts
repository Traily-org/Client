import { ApiError } from "@/lib/api/client";
import type { SessionTokenStore } from "@/lib/api/session-tokens";
import type { UserCache } from "@/lib/secure-storage";
import { setAnonymous, setAuthenticated } from "@/store/session";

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

export function createSessionService(
    api: AuthApi,
    tokens: SessionTokenStore,
    users: UserCache,
): SessionService {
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
        await tokens.clear();
        await users.clear();
        setAnonymous();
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
                await tx.clear();
                await users.clear();
                setAnonymous();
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

    return {
        async hydrate() {
            if (!(await tokens.get())) {
                await users.clear();
                return setAnonymous();
            }
            const generation = tokens.generation();
            try {
                await check();
            } catch {
                // Offline, timeout or server error: the tokens may still be
                // valid. Restore the last user so the app (offline maps, hike
                // in progress) stays usable, and check again once online.
                await tokens.runIfCurrent(generation, async () => {
                    unchecked = true;
                    const cached = await users.get();
                    if (cached) setAuthenticated(cached);
                    else setAnonymous();
                });
            }
        },
        revalidate() {
            if (!unchecked) return Promise.resolve();
            checking ??= check()
                .catch(() => {
                    // Still unreachable: keep the session, check next time.
                })
                .finally(() => {
                    checking = null;
                });
            return checking;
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
