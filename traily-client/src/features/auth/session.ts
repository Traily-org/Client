import { ApiError, type TokenStore } from "@/lib/api/client";
import type { UserCache } from "@/lib/secure-storage";
import { setAnonymous, setAuthenticated } from "@/store/session";

import type { AuthApi, AuthResult, LoginInput, RegisterInput } from "./types";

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
    tokens: TokenStore,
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
    // session stays as it is, to check again later.
    async function check() {
        try {
            const user = await api.me();
            unchecked = false;
            await users.set(user);
            setAuthenticated(user);
        } catch (err) {
            if (isSessionRefused(err)) await signOutLocally();
            else throw err;
        }
    }

    return {
        async hydrate() {
            if (!(await tokens.get())) {
                await users.clear();
                return setAnonymous();
            }
            try {
                await check();
            } catch {
                // Offline, timeout or server error: the tokens may still be
                // valid. Restore the last user so the app (offline maps, hike
                // in progress) stays usable, and check again once online.
                unchecked = true;
                const cached = await users.get();
                if (cached) setAuthenticated(cached);
                else setAnonymous();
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
