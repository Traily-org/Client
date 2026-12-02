// HTTP client for the Go API: { data } / { error: { code, message } } envelope,
// Bearer injection, and a single shared refresh when a request gets a 401.

import type { SessionTokenStore, Tokens } from "./session-tokens";

export type { Tokens, TokenStore } from "./session-tokens";

export class ApiError extends Error {
    constructor(
        readonly status: number,
        readonly code: string,
        message: string,
        /** How long the server asks to wait before trying again, if it does. */
        readonly retryAfterMs: number | null = null,
    ) {
        super(message);
        this.name = "ApiError";
    }
}

/** Reads `Retry-After` in seconds, the only form the API sends. */
export function parseRetryAfter(value: string | null): number | null {
    return value !== null && /^\d+$/.test(value) ? Number(value) * 1000 : null;
}

export interface RequestOptions {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
    /** Defaults to true: sends the access token and refreshes it on 401. */
    auth?: boolean;
    /** Overrides the client timeout, for slow endpoints. */
    timeoutMs?: number;
}

export interface ApiClient {
    request<T>(path: string, options?: RequestOptions): Promise<T>;
}

export interface ApiClientConfig {
    baseUrl: string;
    timeoutMs: number;
    /** Shared with the session, so a sign out cancels a refresh in flight. */
    tokens: SessionTokenStore;
    /**
     * Called once the refresh token is rejected: the session is over. Runs
     * with the tokens queue held, so a sign in cannot slip in before it ends.
     */
    onSessionExpired: () => void | Promise<void>;
    fetch?: typeof fetch;
}

interface TokensDto {
    access_token: string;
    refresh_token: string;
}

/** Reads `{ tokens: { access_token, refresh_token } }` (auth responses). */
export function readTokens(data: unknown): Tokens | null {
    const tokens = isRecord(data) ? data.tokens : undefined;
    if (
        !isRecord(tokens) ||
        typeof tokens.access_token !== "string" ||
        typeof tokens.refresh_token !== "string"
    ) {
        return null;
    }
    const dto = tokens as unknown as TokensDto;
    return { accessToken: dto.access_token, refreshToken: dto.refresh_token };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

async function readJson(response: Response): Promise<unknown> {
    const text = await response.text();
    if (!text) return undefined;
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

function toApiError({ status, json, retryAfterMs }: ApiResponse): ApiError {
    const error = isRecord(json) ? json.error : undefined;
    if (isRecord(error) && typeof error.message === "string") {
        const code = typeof error.code === "string" ? error.code : "http_error";
        return new ApiError(status, code, error.message, retryAfterMs);
    }
    return new ApiError(status, "http_error", `HTTP ${status}`, retryAfterMs);
}

/** Status and decoded body, both read before the timeout. */
interface ApiResponse {
    status: number;
    ok: boolean;
    json: unknown;
    retryAfterMs: number | null;
}

/**
 * Outcome of a refresh: new tokens, a refusal from the server (the session is
 * over), or a failure to get an answer (offline, timeout, 429, 5xx), where the
 * refresh token may still be valid and must be kept.
 */
type RefreshResult =
    | { kind: "refreshed" }
    | { kind: "rejected" }
    | { kind: "unavailable"; error: ApiError };

/** Answers that mean the server refuses the refresh token itself. */
const REFRESH_REJECTED = new Set([400, 401, 403]);

/** Rejects once `signal` aborts, for steps that might ignore it. */
function whenAborted(signal: AbortSignal): Promise<never> {
    return new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("aborted")));
    });
}

export function createApiClient(config: ApiClientConfig): ApiClient {
    const doFetch = config.fetch ?? fetch;
    let refreshing: Promise<RefreshResult> | null = null;

    // The timeout covers the whole exchange, body included: fetch may resolve
    // on the headers alone, then stall while reading the body.
    async function send(
        path: string,
        method: string,
        body: unknown,
        accessToken: string | null,
        timeoutMs = config.timeoutMs,
    ): Promise<ApiResponse> {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        const aborted = whenAborted(controller.signal);
        aborted.catch(() => {});
        const headers: Record<string, string> = { Accept: "application/json" };
        if (body !== undefined) headers["Content-Type"] = "application/json";
        if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
        try {
            const response = await Promise.race([
                doFetch(`${config.baseUrl}${path}`, {
                    method,
                    headers,
                    body: body === undefined ? undefined : JSON.stringify(body),
                    signal: controller.signal,
                }),
                aborted,
            ]);
            const json = await Promise.race([readJson(response), aborted]);
            return {
                status: response.status,
                ok: response.ok,
                json,
                retryAfterMs: parseRetryAfter(
                    response.headers.get("Retry-After"),
                ),
            };
        } catch (err) {
            if (controller.signal.aborted) {
                throw new ApiError(0, "timeout", "La requête a expiré");
            }
            throw new ApiError(
                0,
                "network_error",
                err instanceof Error ? err.message : "Erreur réseau",
            );
        } finally {
            clearTimeout(timer);
        }
    }

    async function refresh(): Promise<RefreshResult> {
        // A sign out or sign in after this point makes the new tokens stale.
        const generation = config.tokens.generation();
        const tokens = await config.tokens.get();
        if (!tokens) return { kind: "rejected" };
        let response: ApiResponse;
        try {
            response = await send(
                "/auth/refresh",
                "POST",
                { refresh_token: tokens.refreshToken },
                null,
            );
        } catch (err) {
            return { kind: "unavailable", error: err as ApiError };
        }
        if (REFRESH_REJECTED.has(response.status)) return { kind: "rejected" };
        if (!response.ok) {
            return {
                kind: "unavailable",
                error: toApiError(response),
            };
        }
        const next = readTokens(
            isRecord(response.json) ? response.json.data : undefined,
        );
        if (!next) {
            return {
                kind: "unavailable",
                error: new ApiError(
                    response.status,
                    "http_error",
                    "Réponse de renouvellement illisible",
                ),
            };
        }
        // Signed in or out meanwhile: drop these tokens, they are stale.
        if (
            !(await config.tokens.runIfCurrent(generation, (tx) =>
                tx.set(next),
            ))
        ) {
            return { kind: "rejected" };
        }
        return { kind: "refreshed" };
    }

    // Concurrent 401s share the same refresh call.
    function refreshOnce(): Promise<RefreshResult> {
        refreshing ??= refresh().finally(() => {
            refreshing = null;
        });
        return refreshing;
    }

    // Only ends the session the request was made in: a sign in since then
    // started another one, which a late 401 must not clear.
    async function endSession(generation: number) {
        await config.tokens.runIfCurrent(generation, async (tx) => {
            try {
                await tx.clear();
            } catch {
                // Storage failure: the tokens may stay on the phone, but this
                // session is over all the same. The caller still gets the 401.
            } finally {
                await config.onSessionExpired();
            }
        });
    }

    async function request<T>(
        path: string,
        options: RequestOptions = {},
    ): Promise<T> {
        const { method = "GET", body, auth = true, timeoutMs } = options;
        const generation = config.tokens.generation();
        const token = auth
            ? ((await config.tokens.get())?.accessToken ?? null)
            : null;

        let response = await send(path, method, body, token, timeoutMs);

        if (response.status === 401 && auth) {
            const result = await refreshOnce();
            if (result.kind === "unavailable") {
                // Keep the tokens: the refresh may work once back online.
                throw result.error;
            }
            if (result.kind === "refreshed") {
                const retryToken = (await config.tokens.get())?.accessToken;
                response = await send(
                    path,
                    method,
                    body,
                    retryToken ?? null,
                    timeoutMs,
                );
            }
            // Refused refresh token, or fresh tokens refused too.
            if (response.status === 401) await endSession(generation);
        }

        if (!response.ok) throw toApiError(response);
        return (isRecord(response.json) ? response.json.data : undefined) as T;
    }

    return { request };
}
