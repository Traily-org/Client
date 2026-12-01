import { createApiClient, type Tokens } from "@/lib/api/client";
import { createSessionTokenStore } from "@/lib/api/session-tokens";
import type { User } from "@/types/user";

import { createAuthApi } from "../api";
import { createSessionService } from "../session";

// Test helper: the real session service, auth API and HTTP client, on a
// `fetch` that answers /auth/* like the backend does, with tokens kept in
// memory instead of SecureStore. Test-only: the app always calls the API.

interface Registered {
    password: string;
    name: string;
}

function json(status: number, body: unknown): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

function authResponse(email: string, name: string) {
    return json(200, {
        data: {
            user: { id: `user-${email}`, email, name, role: "user" },
            tokens: {
                access_token: "access",
                refresh_token: "refresh",
                token_type: "Bearer",
            },
        },
    });
}

/** Accounts known to the fake server: email → password and name. */
export function createFakeAuthSession(
    accounts: Record<string, Registered> = {},
) {
    const users = new Map(Object.entries(accounts));
    let stored: Tokens | null = null;
    const tokens = createSessionTokenStore({
        get: async () => stored,
        set: async (value: Tokens) => {
            stored = value;
        },
        clear: async () => {
            stored = null;
        },
    });
    let cachedUser: User | null = null;
    const userCache = {
        get: async () => cachedUser,
        set: async (user: User) => {
            cachedUser = user;
        },
        clear: async () => {
            cachedUser = null;
        },
    };

    async function fakeFetch(
        input: RequestInfo | URL,
        init?: RequestInit,
    ): Promise<Response> {
        const path = String(input).replace(/^.*\/api\/v1/, "");
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<
            string,
            string
        >;
        if (path === "/auth/login") {
            const user = users.get(body.email);
            if (!user || user.password !== body.password) {
                return json(401, {
                    error: {
                        code: "UNAUTHORIZED",
                        message: "invalid email or password",
                    },
                });
            }
            return authResponse(body.email, user.name);
        }
        if (path === "/auth/register") {
            if (users.has(body.email)) {
                return json(409, {
                    error: { code: "CONFLICT", message: "email taken" },
                });
            }
            users.set(body.email, { password: body.password, name: body.name });
            return authResponse(body.email, body.name);
        }
        return json(404, {
            error: { code: "NOT_FOUND", message: "not found" },
        });
    }

    const client = createApiClient({
        baseUrl: "http://api.test/api/v1",
        timeoutMs: 1000,
        tokens,
        onSessionExpired: () => {},
        fetch: fakeFetch,
    });
    return createSessionService(createAuthApi(client), tokens, userCache);
}
