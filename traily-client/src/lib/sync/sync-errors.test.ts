import { ApiError } from "@/lib/api/client";

import {
    backoffMs,
    classifySyncError,
    PermanentSyncError,
} from "./sync-errors";

describe("classifySyncError", () => {
    it.each([
        [new ApiError(0, "network_error", "x"), { kind: "network" }],
        [new ApiError(0, "timeout", "x"), { kind: "network" }],
        [new ApiError(401, "UNAUTHORIZED", "x"), { kind: "session" }],
        [new ApiError(403, "ACCOUNT_BANNED", "x"), { kind: "session" }],
        [
            new ApiError(429, "RATE_LIMITED", "x", 30_000),
            { kind: "retry", afterMs: 30_000 },
        ],
        [
            new ApiError(408, "http_error", "x"),
            { kind: "retry", afterMs: null },
        ],
        [
            new ApiError(503, "http_error", "x"),
            { kind: "retry", afterMs: null },
        ],
        // A 2xx the client could not read.
        [
            new ApiError(200, "http_error", "x"),
            { kind: "retry", afterMs: null },
        ],
        [new ApiError(400, "VALIDATION_ERROR", "x"), { kind: "permanent" }],
        [new ApiError(403, "FORBIDDEN", "x"), { kind: "permanent" }],
        [new PermanentSyncError("x"), { kind: "permanent" }],
        [new Error("x"), { kind: "retry", afterMs: null }],
        ["x", { kind: "retry", afterMs: null }],
    ])("classifies %p", (error, expected) => {
        expect(classifySyncError(error)).toEqual(expected);
    });
});

describe("backoffMs", () => {
    it.each([
        [1, 2_000],
        [2, 4_000],
        [3, 8_000],
        [8, 256_000],
        [9, 300_000],
        [5_000, 300_000],
    ])("after failure %i, waits up to %i ms", (attempts, ms) => {
        expect(backoffMs(attempts, () => 1)).toBe(ms);
        expect(backoffMs(attempts, () => 0)).toBe(ms * 0.8);
    });
});
