import { createApiClient, type Tokens, type TokenStore } from "./client";

const OLD: Tokens = {
    accessToken: "access-secret-1",
    refreshToken: "refresh-secret-1",
};
const NEW: Tokens = {
    accessToken: "access-secret-2",
    refreshToken: "refresh-secret-2",
};
const SECRETS = [
    OLD.accessToken,
    OLD.refreshToken,
    NEW.accessToken,
    NEW.refreshToken,
];
const CONSOLE_METHODS = ["log", "info", "warn", "error", "debug"] as const;

function json(status: number, body?: unknown): Response {
    return new Response(body === undefined ? null : JSON.stringify(body), {
        status,
    });
}

const refreshed = () =>
    json(200, {
        data: {
            tokens: {
                access_token: NEW.accessToken,
                refresh_token: NEW.refreshToken,
            },
        },
    });

function bearer(init: RequestInit | undefined): string | undefined {
    return (init?.headers as Record<string, string>).Authorization;
}

const SCENARIOS: Record<string, typeof fetch> = {
    success: async () => json(200, { data: "ok" }),
    "401 then refresh": async (url, init) =>
        String(url).endsWith("/auth/refresh")
            ? refreshed()
            : bearer(init) === `Bearer ${NEW.accessToken}`
              ? json(200, { data: "ok" })
              : json(401),
    "refresh refused": async () => json(401),
    "refresh network error": async (url) => {
        if (String(url).endsWith("/auth/refresh")) {
            throw new TypeError("Network request failed");
        }
        return json(401);
    },
    "request network error": async () => {
        throw new TypeError("Network request failed");
    },
};

describe("tokens never leak", () => {
    let spies: jest.SpyInstance[];

    beforeEach(() => {
        spies = CONSOLE_METHODS.map((method) =>
            jest.spyOn(console, method).mockImplementation(() => {}),
        );
    });

    afterEach(() => {
        spies.forEach((spy) => spy.mockRestore());
    });

    it.each(Object.entries(SCENARIOS))(
        "not in the logs nor the errors: %s",
        async (_name, handler) => {
            let stored: Tokens | null = OLD;
            const tokens: TokenStore = {
                get: async () => stored,
                set: async (next) => {
                    stored = next;
                },
                clear: async () => {
                    stored = null;
                },
            };
            const client = createApiClient({
                baseUrl: "https://api.test/api/v1",
                timeoutMs: 50,
                tokens,
                onSessionExpired: () => {},
                fetch: handler,
            });

            const error = await client.request("/x").then(
                () => null,
                (err: unknown) => err,
            );

            const logged = spies
                .flatMap((spy) => spy.mock.calls.flat())
                .map((arg) => String(arg));
            const thrown =
                error instanceof Error
                    ? [error.message, error.stack ?? ""]
                    : [];
            for (const text of [...logged, ...thrown]) {
                for (const secret of SECRETS) {
                    expect(text).not.toContain(secret);
                }
            }
        },
    );
});
