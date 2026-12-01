import {
    ApiError,
    createApiClient,
    type Tokens,
    type TokenStore,
} from "./client";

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
    const client = createApiClient({
        baseUrl: "https://api.test/api/v1",
        timeoutMs: 50,
        tokens,
        onSessionExpired,
        fetch: fetchMock as typeof fetch,
    });
    return { client, fetchMock, onSessionExpired, tokens };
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

    it("sends extra headers without letting them replace the Bearer", async () => {
        const { client, fetchMock } = setup(
            memoryTokens({ accessToken: "a1", refreshToken: "r1" }),
        );
        await client.request("/x", {
            headers: { "X-Trace": "t1", authorization: "Bearer evil" },
        });
        const headers = fetchMock.mock.calls[0][1]?.headers as Record<
            string,
            string
        >;
        expect(headers["X-Trace"]).toBe("t1");
        expect(headers.Authorization).toBe("Bearer a1");
        expect(headers.authorization).toBeUndefined();
    });

    it("keeps extra headers on the retry after a refresh", async () => {
        const { client, fetchMock } = setup(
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
        await client.request("/x", { headers: { "X-Trace": "t1" } });
        const calls = fetchMock.mock.calls;
        const refresh = calls.find(([url]) =>
            String(url).endsWith("/auth/refresh"),
        );
        const last = calls[calls.length - 1][1]?.headers as Record<
            string,
            string
        >;
        expect(last["X-Trace"]).toBe("t1");
        expect(
            (refresh?.[1]?.headers as Record<string, string>)["X-Trace"],
        ).toBeUndefined();
    });

    it("reads Retry-After on a 429", async () => {
        const { client } = setup(
            memoryTokens(),
            async () =>
                new Response(
                    JSON.stringify({
                        error: {
                            code: "RATE_LIMITED",
                            message: "too many requests",
                        },
                    }),
                    { status: 429, headers: { "Retry-After": "12" } },
                ),
        );
        await expect(client.request("/x")).rejects.toMatchObject({
            status: 429,
            code: "RATE_LIMITED",
            retryAfterMs: 12_000,
            retryable: true,
        });
    });

    describe("when the refresh cannot reach the server", () => {
        function refreshAnswer(answer: typeof fetch) {
            return setup(
                memoryTokens({ accessToken: "old", refreshToken: "r1" }),
                async (url, init) =>
                    String(url).endsWith("/auth/refresh")
                        ? answer(url, init)
                        : json(401),
            );
        }

        const KEPT = { accessToken: "old", refreshToken: "r1" };

        it("keeps the session when the refresh times out", async () => {
            const { client, tokens, onSessionExpired } = refreshAnswer(
                (_url, init) =>
                    new Promise((_resolve, reject) => {
                        init?.signal?.addEventListener("abort", () =>
                            reject(new Error("aborted")),
                        );
                    }),
            );
            await expect(client.request("/x")).rejects.toMatchObject({
                code: "timeout",
                retryable: true,
            });
            expect(tokens.value).toEqual(KEPT);
            expect(onSessionExpired).not.toHaveBeenCalled();
        });

        it("keeps the session when the refresh hits a network error", async () => {
            const { client, tokens, onSessionExpired } = refreshAnswer(
                async () => {
                    throw new TypeError("Network request failed");
                },
            );
            await expect(client.request("/x")).rejects.toMatchObject({
                code: "network_error",
                status: 0,
            });
            expect(tokens.value).toEqual(KEPT);
            expect(onSessionExpired).not.toHaveBeenCalled();
        });

        it("keeps the session when the refresh gets a 503", async () => {
            const { client, tokens, onSessionExpired } = refreshAnswer(
                async () =>
                    json(503, {
                        error: { code: "INTERNAL_ERROR", message: "down" },
                    }),
            );
            await expect(client.request("/x")).rejects.toMatchObject({
                status: 503,
                retryable: true,
            });
            expect(tokens.value).toEqual(KEPT);
            expect(onSessionExpired).not.toHaveBeenCalled();
        });

        it("keeps the session when the refresh is rate limited", async () => {
            const { client, tokens, onSessionExpired } = refreshAnswer(
                async () =>
                    new Response(
                        JSON.stringify({
                            error: {
                                code: "RATE_LIMITED",
                                message: "too many requests",
                            },
                        }),
                        { status: 429, headers: { "Retry-After": "30" } },
                    ),
            );
            await expect(client.request("/x")).rejects.toMatchObject({
                status: 429,
                retryAfterMs: 30_000,
            });
            expect(tokens.value).toEqual(KEPT);
            expect(onSessionExpired).not.toHaveBeenCalled();
        });

        it("ends the session when the refresh is refused for a ban", async () => {
            const { client, tokens, onSessionExpired } = refreshAnswer(
                async () =>
                    json(403, {
                        error: {
                            code: "ACCOUNT_BANNED",
                            message: "account permanently banned",
                        },
                    }),
            );
            await expect(client.request("/x")).rejects.toMatchObject({
                status: 401,
            });
            expect(tokens.value).toBeNull();
            expect(onSessionExpired).toHaveBeenCalledTimes(1);
        });

        it("ends the session when the refresh answers an unreadable 200", async () => {
            const { client, tokens, onSessionExpired } = refreshAnswer(
                async () => json(200, { data: {} }),
            );
            await expect(client.request("/x")).rejects.toMatchObject({
                status: 401,
            });
            expect(tokens.value).toBeNull();
            expect(onSessionExpired).toHaveBeenCalledTimes(1);
        });
    });

    it("ends the session as before when the new tokens cannot be stored", async () => {
        const tokens = memoryTokens({ accessToken: "old", refreshToken: "r1" });
        tokens.set = async () => {
            throw new Error("secure store unavailable");
        };
        const { client, onSessionExpired } = setup(tokens, async (url) =>
            String(url).endsWith("/auth/refresh")
                ? json(200, {
                      data: {
                          tokens: { access_token: "new", refresh_token: "r2" },
                      },
                  })
                : json(401),
        );
        await expect(client.request("/x")).rejects.toMatchObject({
            status: 401,
        });
        expect(tokens.value).toBeNull();
        expect(onSessionExpired).toHaveBeenCalledTimes(1);
    });

    it("retries without refreshing when another request already renewed the token", async () => {
        const tokens = memoryTokens({ accessToken: "old", refreshToken: "r1" });
        const { client, fetchMock, onSessionExpired } = setup(
            tokens,
            async (url, init) => {
                if (String(url).endsWith("/auth/refresh")) {
                    return json(500);
                }
                if (authHeader(init) === "Bearer new") {
                    return json(200, { data: "b" });
                }
                // Another request finished its refresh meanwhile.
                tokens.value = { accessToken: "new", refreshToken: "r2" };
                return json(401);
            },
        );
        await expect(client.request("/b")).resolves.toBe("b");
        const urls = fetchMock.mock.calls.map(([url]) => String(url));
        expect(urls.some((url) => url.endsWith("/auth/refresh"))).toBe(false);
        expect(authHeader(fetchMock.mock.calls[1][1])).toBe("Bearer new");
        expect(onSessionExpired).not.toHaveBeenCalled();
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
});
