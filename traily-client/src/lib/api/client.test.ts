import {
    ApiError,
    createApiClient,
    parseRetryAfter,
    type Tokens,
    type TokenStore,
} from "./client";
import { createSessionTokenStore } from "./session-tokens";

function memoryTokens(initial: Tokens | null = null): TokenStore & {
    value: Tokens | null;
} {
    return {
        value: initial,
        async get() {
            return this.value;
        },
        async set(tokens) {
            this.value = tokens;
        },
        async clear() {
            this.value = null;
        },
    };
}

function json(status: number, body?: unknown): Response {
    return new Response(body === undefined ? null : JSON.stringify(body), {
        status,
    });
}

function setup(tokens = memoryTokens(), handler?: typeof fetch) {
    const fetchMock = jest.fn(handler ?? (async () => json(200, { data: 1 })));
    const onSessionExpired = jest.fn();
    const session = createSessionTokenStore(tokens);
    const client = createApiClient({
        baseUrl: "https://api.test/api/v1",
        timeoutMs: 50,
        tokens: session,
        onSessionExpired,
        fetch: fetchMock as typeof fetch,
    });
    return { client, fetchMock, onSessionExpired, tokens, session };
}

function authHeader(init: RequestInit | undefined): string | undefined {
    return (init?.headers as Record<string, string>).Authorization;
}

describe("createApiClient", () => {
    it("unwraps the data envelope", async () => {
        const { client } = setup(memoryTokens(), async () =>
            json(200, { data: { id: "42" } }),
        );
        await expect(client.request("/x")).resolves.toEqual({ id: "42" });
    });

    it("returns undefined on 204", async () => {
        const { client } = setup(memoryTokens(), async () => json(204));
        await expect(client.request("/x")).resolves.toBeUndefined();
    });

    it("decodes the error envelope into an ApiError", async () => {
        const { client } = setup(memoryTokens(), async () =>
            json(409, { error: { code: "email_taken", message: "Déjà pris" } }),
        );
        await expect(client.request("/x")).rejects.toMatchObject({
            status: 409,
            code: "email_taken",
            message: "Déjà pris",
        });
    });

    it("falls back to a generic error when the body is not an envelope", async () => {
        const { client } = setup(memoryTokens(), async () =>
            json(500, { error: "boom" }),
        );
        await expect(client.request("/x")).rejects.toMatchObject({
            status: 500,
            code: "http_error",
        });
    });

    it("sends the Bearer token and JSON body", async () => {
        const { client, fetchMock } = setup(
            memoryTokens({ accessToken: "a1", refreshToken: "r1" }),
        );
        await client.request("/x", { method: "POST", body: { a: 1 } });
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("https://api.test/api/v1/x");
        expect(authHeader(init)).toBe("Bearer a1");
        expect(init?.body).toBe('{"a":1}');
    });

    it("does not send the token when auth is false", async () => {
        const { client, fetchMock } = setup(
            memoryTokens({ accessToken: "a1", refreshToken: "r1" }),
        );
        await client.request("/auth/login", { auth: false });
        expect(authHeader(fetchMock.mock.calls[0][1])).toBeUndefined();
    });

    it("refreshes on 401 and retries with the new token", async () => {
        const { client, tokens } = setup(
            memoryTokens({ accessToken: "old", refreshToken: "r1" }),
            async (url, init) => {
                if (String(url).endsWith("/auth/refresh")) {
                    return json(200, {
                        data: {
                            tokens: {
                                access_token: "new",
                                refresh_token: "r2",
                            },
                        },
                    });
                }
                return authHeader(init) === "Bearer new"
                    ? json(200, { data: "ok" })
                    : json(401);
            },
        );
        await expect(client.request("/x")).resolves.toBe("ok");
        expect(tokens.value).toEqual({
            accessToken: "new",
            refreshToken: "r2",
        });
    });

    it("shares a single refresh between concurrent 401s", async () => {
        let refreshCalls = 0;
        const { client } = setup(
            memoryTokens({ accessToken: "old", refreshToken: "r1" }),
            async (url, init) => {
                if (String(url).endsWith("/auth/refresh")) {
                    refreshCalls++;
                    await new Promise((r) => setTimeout(r, 5));
                    return json(200, {
                        data: {
                            tokens: {
                                access_token: "new",
                                refresh_token: "r2",
                            },
                        },
                    });
                }
                return authHeader(init) === "Bearer new"
                    ? json(200, { data: "ok" })
                    : json(401);
            },
        );
        await Promise.all([client.request("/a"), client.request("/b")]);
        expect(refreshCalls).toBe(1);
    });

    it("clears tokens and ends the session when refresh fails", async () => {
        const { client, tokens, onSessionExpired } = setup(
            memoryTokens({ accessToken: "old", refreshToken: "r1" }),
            async () => json(401),
        );
        await expect(client.request("/x")).rejects.toMatchObject({
            status: 401,
        });
        expect(tokens.value).toBeNull();
        expect(onSessionExpired).toHaveBeenCalledTimes(1);
    });

    it("maps network failures to network_error", async () => {
        const { client } = setup(memoryTokens(), async () => {
            throw new TypeError("Network request failed");
        });
        await expect(client.request("/x")).rejects.toMatchObject({
            status: 0,
            code: "network_error",
        });
    });

    it("aborts after the timeout", async () => {
        const { client } = setup(
            memoryTokens(),
            (_url, init) =>
                new Promise((_resolve, reject) => {
                    init?.signal?.addEventListener("abort", () =>
                        reject(new Error("aborted")),
                    );
                }),
        );
        const error = await client.request("/x").catch((e: unknown) => e);
        expect(error).toBeInstanceOf(ApiError);
        expect(error).toMatchObject({ code: "timeout" });
    });

    it("lets a request wait longer than the default timeout", async () => {
        const { client } = setup(
            memoryTokens(),
            () =>
                new Promise((resolve) =>
                    setTimeout(() => resolve(json(200, { data: "slow" })), 100),
                ),
        );
        await expect(client.request("/x", { timeoutMs: 200 })).resolves.toBe(
            "slow",
        );
    });

    it.each([
        ["offline", () => Promise.reject(new TypeError("Network failed"))],
        ["rate limited", async () => json(429)],
        ["down", async () => json(503)],
    ])(
        "keeps the tokens when the refresh fails because the server is %s",
        async (_case, refreshAnswer) => {
            const { client, tokens, onSessionExpired } = setup(
                memoryTokens({ accessToken: "old", refreshToken: "r1" }),
                async (url) =>
                    String(url).endsWith("/auth/refresh")
                        ? refreshAnswer()
                        : json(401),
            );
            const error = await client.request("/x").catch((e: unknown) => e);
            expect(error).toBeInstanceOf(ApiError);
            expect(error).not.toMatchObject({ status: 401 });
            expect(tokens.value).toEqual({
                accessToken: "old",
                refreshToken: "r1",
            });
            expect(onSessionExpired).not.toHaveBeenCalled();
        },
    );

    it("drops a refresh that ends after a sign out", async () => {
        let answerRefresh = () => {};
        let refreshStarted = () => {};
        const started = new Promise<void>((r) => (refreshStarted = r));
        const { client, tokens, session } = setup(
            memoryTokens({ accessToken: "old", refreshToken: "r1" }),
            async (url, init) => {
                if (!String(url).endsWith("/auth/refresh")) {
                    return authHeader(init) === "Bearer new"
                        ? json(200, { data: "ok" })
                        : json(401);
                }
                refreshStarted();
                await new Promise<void>((r) => (answerRefresh = r));
                return json(200, {
                    data: {
                        tokens: { access_token: "new", refresh_token: "r2" },
                    },
                });
            },
        );
        const pending = client.request("/x", { timeoutMs: 1000 });
        await started;
        await session.clear();
        answerRefresh();
        await pending.catch(() => {});
        expect(tokens.value).toBeNull();
    });

    it("never clears a session started after the request", async () => {
        let answer = () => {};
        let requestSent = () => {};
        const sent = new Promise<void>((r) => (requestSent = r));
        const { client, tokens, session, onSessionExpired } = setup(
            memoryTokens({ accessToken: "old", refreshToken: "r1" }),
            async (url) => {
                if (String(url).endsWith("/auth/refresh")) return json(401);
                requestSent();
                await new Promise<void>((r) => (answer = r));
                return json(401);
            },
        );
        const pending = client.request("/x", { timeoutMs: 1000 });
        await sent;
        await session.set({ accessToken: "a2", refreshToken: "r2" });
        answer();
        await pending.catch(() => {});
        expect(tokens.value).toEqual({ accessToken: "a2", refreshToken: "r2" });
        expect(onSessionExpired).not.toHaveBeenCalled();
    });

    it("times out when the body never arrives", async () => {
        const { client } = setup(
            memoryTokens(),
            async () =>
                ({
                    status: 200,
                    ok: true,
                    text: () => new Promise<string>(() => {}),
                }) as unknown as Response,
        );
        await expect(client.request("/x")).rejects.toMatchObject({
            code: "timeout",
        });
    });

    it("maps a connection lost while reading the body to network_error", async () => {
        const { client } = setup(
            memoryTokens(),
            async () =>
                ({
                    status: 200,
                    ok: true,
                    text: () =>
                        Promise.reject(new TypeError("connection lost")),
                }) as unknown as Response,
        );
        await expect(client.request("/x")).rejects.toMatchObject({
            status: 0,
            code: "network_error",
        });
    });

    it("ends the session even when the tokens cannot be cleared", async () => {
        const tokens = memoryTokens({ accessToken: "old", refreshToken: "r1" });
        tokens.clear = async () => {
            throw new Error("keychain unavailable");
        };
        const { client, onSessionExpired } = setup(tokens, async () =>
            json(401, { error: { code: "UNAUTHORIZED", message: "no" } }),
        );
        await expect(client.request("/x")).rejects.toMatchObject({
            status: 401,
        });
        expect(onSessionExpired).toHaveBeenCalledTimes(1);
    });
});

describe("Retry-After", () => {
    function rateLimited(): Response {
        return new Response(
            JSON.stringify({ error: { code: "RATE_LIMITED", message: "x" } }),
            { status: 429, headers: { "Retry-After": "30" } },
        );
    }

    it("tells how long to wait on a refused request", async () => {
        const { client } = setup(memoryTokens(), async () => rateLimited());

        await expect(client.request("/x")).rejects.toMatchObject({
            status: 429,
            retryAfterMs: 30_000,
        });
    });

    it("tells how long to wait on a refused refresh", async () => {
        const tokens = memoryTokens({ accessToken: "a", refreshToken: "r" });
        const { client } = setup(tokens, async (input) =>
            String(input).endsWith("/auth/refresh") ? rateLimited() : json(401),
        );

        await expect(client.request("/x")).rejects.toMatchObject({
            status: 429,
            retryAfterMs: 30_000,
        });
    });

    it("has no delay by default", () => {
        expect(new ApiError(404, "NOT_FOUND", "x").retryAfterMs).toBeNull();
    });

    it.each([
        ["30", 30_000],
        ["0", 0],
        [null, null],
        ["", null],
        ["abc", null],
        ["-5", null],
        ["Wed, 21 Oct 2026 07:28:00 GMT", null],
    ])("reads %p as %p", (value, expected) => {
        expect(parseRetryAfter(value)).toBe(expected);
    });
});
