// HTTP client for the Go API: { data } / { error: { code, message } } envelope,
// Bearer injection, and a single shared refresh when a request gets a 401.
// A refresh refused by the server ends the session; a refresh that cannot
// reach it (timeout, network, 5xx, 429) keeps the tokens and throws a
// retryable ApiError.

import { ApiError, parseRetryAfter } from "./errors";

export {
    API_ERROR_CODES,
    ApiError,
    isApiError,
    type ApiErrorCode,
    type ClientErrorCode,
} from "./errors";

export interface Tokens {
    accessToken: string;
    refreshToken: string;
}

export interface TokenStore {
    get(): Promise<Tokens | null>;
    set(tokens: Tokens): Promise<void>;
    clear(): Promise<void>;
}

export interface RequestOptions {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
    /** Defaults to true: sends the access token and refreshes it on 401. */
    auth?: boolean;
    /** Overrides the client timeout, for slow endpoints. */
    timeoutMs?: number;
    /**
     * Extra headers. They can never replace `Authorization`. On the web build
     * the browser blocks any header the backend's CORS does not allow: check
     * the backend before adding one. Native builds are not affected.
     */
    headers?: Record<string, string>;
}

type RefreshOutcome =
    | { kind: "refreshed" }
    | { kind: "rejected" }
    | { kind: "unavailable"; error: ApiError };

interface SendOptions {
    method: string;
    body: unknown;
    accessToken: string | null;
    timeoutMs?: number;
    headers?: Record<string, string>;
}

export interface ApiClient {
    request<T>(path: string, options?: RequestOptions): Promise<T>;
}

export interface ApiClientConfig {
    baseUrl: string;
    timeoutMs: number;
    tokens: TokenStore;
    /** Called once the refresh token is rejected: the session is over. */
    onSessionExpired: () => void;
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

function toApiError(status: number, body: unknown, headers: Headers): ApiError {
    const retryAfterMs =
        status === 429 ? parseRetryAfter(headers.get("Retry-After")) : null;
    const error = isRecord(body) ? body.error : undefined;
    if (isRecord(error) && typeof error.message === "string") {
        const code = typeof error.code === "string" ? error.code : "http_error";
        return new ApiError(status, code, error.message, retryAfterMs);
    }
    return new ApiError(status, "http_error", `HTTP ${status}`, retryAfterMs);
}

export function createApiClient(config: ApiClientConfig): ApiClient {
    const doFetch = config.fetch ?? fetch;
    let refreshing: Promise<RefreshOutcome> | null = null;

    async function send(
        path: string,
        {
            method,
            body,
            accessToken,
            timeoutMs = config.timeoutMs,
            headers: extraHeaders = {},
        }: SendOptions,
    ): Promise<Response> {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        const headers: Record<string, string> = { Accept: "application/json" };
        if (body !== undefined) headers["Content-Type"] = "application/json";
        for (const [name, value] of Object.entries(extraHeaders)) {
            if (name.toLowerCase() !== "authorization") headers[name] = value;
        }
        if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
        try {
            return await doFetch(`${config.baseUrl}${path}`, {
                method,
                headers,
                body: body === undefined ? undefined : JSON.stringify(body),
                signal: controller.signal,
            });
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

    async function refresh(): Promise<RefreshOutcome> {
        const tokens = await config.tokens.get();
        if (!tokens) return { kind: "rejected" };
        let response: Response;
        try {
            response = await send("/auth/refresh", {
                method: "POST",
                body: { refresh_token: tokens.refreshToken },
                accessToken: null,
            });
        } catch (err) {
            // Timeout or network failure: the refresh token may still be good.
            if (err instanceof ApiError)
                return { kind: "unavailable", error: err };
            throw err;
        }
        let body: unknown;
        try {
            body = await readJson(response);
            if (response.ok) {
                const next = readTokens(isRecord(body) ? body.data : undefined);
                if (!next) return { kind: "rejected" };
                await config.tokens.set(next);
                return { kind: "refreshed" };
            }
        } catch {
            // Unreadable body or tokens that cannot be stored: end the
            // session, as before, rather than keep a rotated refresh token.
            return { kind: "rejected" };
        }
        if (response.status === 429 || response.status >= 500) {
            return {
                kind: "unavailable",
                error: toApiError(response.status, body, response.headers),
            };
        }
        return { kind: "rejected" };
    }

    // Concurrent 401s share the same refresh call.
    function refreshOnce(): Promise<RefreshOutcome> {
        refreshing ??= refresh().finally(() => {
            refreshing = null;
        });
        return refreshing;
    }

    async function storedAccessToken(): Promise<string | null> {
        return (await config.tokens.get())?.accessToken ?? null;
    }

    async function request<T>(
        path: string,
        options: RequestOptions = {},
    ): Promise<T> {
        const {
            method = "GET",
            body,
            auth = true,
            timeoutMs,
            headers,
        } = options;
        const sentToken = auth ? await storedAccessToken() : null;

        let response = await send(path, {
            method,
            body,
            accessToken: sentToken,
            timeoutMs,
            headers,
        });

        if (response.status === 401 && auth) {
            const current = await storedAccessToken();
            // Renewed by another request meanwhile: retry with it rather than
            // rotating the refresh token once more.
            const outcome: RefreshOutcome =
                current !== null && current !== sentToken
                    ? { kind: "refreshed" }
                    : await refreshOnce();
            // Server out of reach: keep the session, the caller may retry.
            if (outcome.kind === "unavailable") throw outcome.error;
            if (outcome.kind === "refreshed") {
                response = await send(path, {
                    method,
                    body,
                    accessToken: await storedAccessToken(),
                    timeoutMs,
                    headers,
                });
            }
            if (response.status === 401) {
                await config.tokens.clear();
                config.onSessionExpired();
            }
        }

        const json = await readJson(response);
        if (!response.ok) {
            throw toApiError(response.status, json, response.headers);
        }
        return (isRecord(json) ? json.data : undefined) as T;
    }

    return { request };
}
