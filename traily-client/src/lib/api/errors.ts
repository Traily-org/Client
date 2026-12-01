/** Stable error codes of the API's `{ error: { code, message } }` envelope. */
export const API_ERROR_CODES = [
    "VALIDATION_ERROR",
    "UNAUTHORIZED",
    "FORBIDDEN",
    "NOT_FOUND",
    "METHOD_NOT_ALLOWED",
    "CONFLICT",
    "ACCOUNT_BANNED",
    "RATE_LIMITED",
    "PAYLOAD_TOO_LARGE",
    "INTERNAL_ERROR",
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

/** Codes the client sets itself, when no API error envelope is available. */
export type ClientErrorCode = "timeout" | "network_error" | "http_error";

export class ApiError extends Error {
    /** Delay the server asked for before retrying (429), in milliseconds. */
    readonly retryAfterMs: number | null;

    constructor(
        readonly status: number,
        /** An `ApiErrorCode` or `ClientErrorCode`; kept open for new API codes. */
        readonly code: string,
        message: string,
        retryAfterMs: number | null = null,
    ) {
        super(message);
        this.name = "ApiError";
        this.retryAfterMs = retryAfterMs;
    }

    /**
     * True when sending the same request later may succeed: no answer
     * (timeout, network), a server error or a rate limit.
     */
    get retryable(): boolean {
        return this.status === 0 || this.status === 429 || this.status >= 500;
    }
}

export function isApiError(
    err: unknown,
    code?: ApiErrorCode | ClientErrorCode,
): err is ApiError {
    return err instanceof ApiError && (code === undefined || err.code === code);
}

/**
 * Milliseconds from a `Retry-After` header given in seconds (the form the
 * API sends); null for anything else, HTTP dates included.
 */
export function parseRetryAfter(value: string | null): number | null {
    if (value === null || !/^\d+$/.test(value)) return null;
    return Number(value) * 1000;
}
