import { ApiError, isApiError, parseRetryAfter } from "./errors";

describe("ApiError", () => {
    it.each([
        [0, true],
        [500, true],
        [503, true],
        [429, true],
        [400, false],
        [401, false],
        [403, false],
        [404, false],
        [409, false],
    ])("status %i is retryable: %s", (status, expected) => {
        expect(new ApiError(status, "X", "m").retryable).toBe(expected);
    });

    it("keeps the existing fields and defaults retryAfterMs to null", () => {
        const err = new ApiError(404, "NOT_FOUND", "no trail");
        expect(err).toBeInstanceOf(Error);
        expect(err).toMatchObject({
            name: "ApiError",
            status: 404,
            code: "NOT_FOUND",
            message: "no trail",
            retryAfterMs: null,
        });
    });

    it("keeps the delay the server asked for", () => {
        const err = new ApiError(429, "RATE_LIMITED", "slow down", 5000);
        expect(err.retryAfterMs).toBe(5000);
    });
});

describe("isApiError", () => {
    it("narrows on the class and optionally the code", () => {
        const err = new ApiError(429, "RATE_LIMITED", "slow down");
        expect(isApiError(err)).toBe(true);
        expect(isApiError(err, "RATE_LIMITED")).toBe(true);
        expect(isApiError(err, "NOT_FOUND")).toBe(false);
        expect(isApiError(new Error("x"))).toBe(false);
        expect(isApiError(undefined)).toBe(false);
    });
});

describe("parseRetryAfter", () => {
    it.each([
        ["30", 30_000],
        ["0", 0],
        [null, null],
        ["", null],
        ["abc", null],
        ["-5", null],
        ["1.5", null],
        ["Wed, 21 Oct 2026 07:28:00 GMT", null],
    ])("%p gives %p", (value, expected) => {
        expect(parseRetryAfter(value)).toBe(expected);
    });
});
