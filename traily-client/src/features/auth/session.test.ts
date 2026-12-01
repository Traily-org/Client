import { ApiError, type Tokens, type TokenStore } from "@/lib/api/client";
import type { UserCache } from "@/lib/secure-storage";
import { useSessionStore } from "@/store/session";

import { mapAuthResponse } from "./api";
import { createSessionService } from "./session";
import type { AuthApi, User } from "./types";

const user: User = {
    id: "u1",
    email: "alice@example.com",
    username: "alice",
    displayName: null,
    avatarUrl: null,
};

function memoryTokens(initial: Tokens | null = null) {
    let value = initial;
    const store: TokenStore = {
        get: async () => value,
        set: async (t) => {
            value = t;
        },
        clear: async () => {
            value = null;
        },
    };
    return { store, current: () => value };
}

function memoryUsers(initial: User | null = null) {
    let value = initial;
    const cache: UserCache = {
        get: async () => value,
        set: async (u) => {
            value = u;
        },
        clear: async () => {
            value = null;
        },
    };
    return { cache, current: () => value };
}

function fakeApi(overrides: Partial<AuthApi> = {}): AuthApi {
    return {
        login: async () => ({ user, accessToken: "a", refreshToken: "r" }),
        register: async () => ({ user, accessToken: "a", refreshToken: "r" }),
        logout: async () => {},
        me: async () => user,
        ...overrides,
    };
}

beforeEach(() => {
    useSessionStore.setState({ status: "loading", user: null });
});

describe("createSessionService", () => {
    it("hydrates as anonymous without stored tokens", async () => {
        await createSessionService(
            fakeApi(),
            memoryTokens().store,
            memoryUsers().cache,
        ).hydrate();
        expect(useSessionStore.getState().status).toBe("anonymous");
    });

    it("hydrates the user from stored tokens", async () => {
        const tokens = memoryTokens({ accessToken: "a", refreshToken: "r" });
        await createSessionService(
            fakeApi(),
            tokens.store,
            memoryUsers().cache,
        ).hydrate();
        expect(useSessionStore.getState()).toMatchObject({
            status: "authenticated",
            user,
        });
    });

    it("drops rejected tokens on hydrate", async () => {
        const tokens = memoryTokens({ accessToken: "a", refreshToken: "r" });
        const api = fakeApi({
            me: jest.fn(async () => {
                throw new ApiError(401, "unauthorized", "no");
            }),
        });
        await createSessionService(
            api,
            tokens.store,
            memoryUsers().cache,
        ).hydrate();
        expect(tokens.current()).toBeNull();
        expect(useSessionStore.getState().status).toBe("anonymous");
    });

    it("keeps tokens when offline at startup", async () => {
        const tokens = memoryTokens({ accessToken: "a", refreshToken: "r" });
        const api = fakeApi({
            me: async () => {
                throw new ApiError(0, "network_error", "offline");
            },
        });
        await createSessionService(
            api,
            tokens.store,
            memoryUsers().cache,
        ).hydrate();
        expect(tokens.current()).not.toBeNull();
    });

    it("stores tokens on login and clears them on logout", async () => {
        const tokens = memoryTokens();
        const revoked: string[] = [];
        const service = createSessionService(
            fakeApi({
                logout: async (r) => {
                    revoked.push(r);
                },
            }),
            tokens.store,
            memoryUsers().cache,
        );

        await service.login({
            email: "alice@example.com",
            password: "secret12",
        });
        expect(tokens.current()).toEqual({
            accessToken: "a",
            refreshToken: "r",
        });
        expect(useSessionStore.getState().status).toBe("authenticated");

        await service.logout();
        expect(revoked).toEqual(["r"]);
        expect(tokens.current()).toBeNull();
        expect(useSessionStore.getState()).toMatchObject({
            status: "anonymous",
            user: null,
        });
    });

    it("signs out locally even when the server logout fails", async () => {
        const tokens = memoryTokens({ accessToken: "a", refreshToken: "r" });
        const api = fakeApi({
            logout: async () => {
                throw new ApiError(0, "network_error", "offline");
            },
        });
        await createSessionService(
            api,
            tokens.store,
            memoryUsers().cache,
        ).logout();
        expect(tokens.current()).toBeNull();
        expect(useSessionStore.getState().status).toBe("anonymous");
    });

    it("restores the last user when offline at startup", async () => {
        const tokens = memoryTokens({ accessToken: "a", refreshToken: "r" });
        const service = createSessionService(
            fakeApi({
                me: async () => {
                    throw new ApiError(0, "network_error", "offline");
                },
            }),
            tokens.store,
            memoryUsers(user).cache,
        );
        await service.hydrate();
        expect(useSessionStore.getState()).toMatchObject({
            status: "authenticated",
            user,
        });
        expect(tokens.current()).not.toBeNull();
    });

    it("stays signed out offline when no user was kept", async () => {
        const tokens = memoryTokens({ accessToken: "a", refreshToken: "r" });
        const service = createSessionService(
            fakeApi({
                me: async () => {
                    throw new ApiError(503, "http_error", "down");
                },
            }),
            tokens.store,
            memoryUsers().cache,
        );
        await service.hydrate();
        expect(useSessionStore.getState().status).toBe("anonymous");
        expect(tokens.current()).not.toBeNull();
    });

    it("checks a session restored offline once back online", async () => {
        let online = false;
        const fresh = { ...user, displayName: "Alice" };
        const users = memoryUsers(user);
        const service = createSessionService(
            fakeApi({
                me: async () => {
                    if (!online) throw new ApiError(0, "timeout", "slow");
                    return fresh;
                },
            }),
            memoryTokens({ accessToken: "a", refreshToken: "r" }).store,
            users.cache,
        );
        await service.hydrate();
        await service.revalidate();
        expect(useSessionStore.getState().user).toEqual(user);

        online = true;
        await service.revalidate();
        expect(useSessionStore.getState().user).toEqual(fresh);
        expect(users.current()).toEqual(fresh);
    });

    it("signs out when the server refuses a session restored offline", async () => {
        let refused = false;
        const tokens = memoryTokens({ accessToken: "a", refreshToken: "r" });
        const users = memoryUsers(user);
        const service = createSessionService(
            fakeApi({
                me: async () => {
                    if (refused) throw new ApiError(401, "UNAUTHORIZED", "no");
                    throw new ApiError(0, "network_error", "offline");
                },
            }),
            tokens.store,
            users.cache,
        );
        await service.hydrate();
        refused = true;
        await service.revalidate();
        expect(useSessionStore.getState().status).toBe("anonymous");
        expect(tokens.current()).toBeNull();
        expect(users.current()).toBeNull();
    });

    it("does not call the server again for a confirmed session", async () => {
        const me = jest.fn(async () => user);
        const service = createSessionService(
            fakeApi({ me }),
            memoryTokens({ accessToken: "a", refreshToken: "r" }).store,
            memoryUsers().cache,
        );
        await service.hydrate();
        await service.revalidate();
        expect(me).toHaveBeenCalledTimes(1);
    });

    it("signs out a banned user at startup", async () => {
        const tokens = memoryTokens({ accessToken: "a", refreshToken: "r" });
        const service = createSessionService(
            fakeApi({
                me: async () => {
                    throw new ApiError(403, "ACCOUNT_BANNED", "banned");
                },
            }),
            tokens.store,
            memoryUsers(user).cache,
        );
        await service.hydrate();
        expect(useSessionStore.getState().status).toBe("anonymous");
        expect(tokens.current()).toBeNull();
    });

    it("trims the e-mail and name but not the password", async () => {
        const login = jest.fn(async () => ({
            user,
            accessToken: "a",
            refreshToken: "r",
        }));
        const register = jest.fn(login);
        const service = createSessionService(
            fakeApi({ login, register }),
            memoryTokens().store,
            memoryUsers().cache,
        );
        await service.login({
            email: " alice@example.com ",
            password: " secret12 ",
        });
        expect(login).toHaveBeenCalledWith({
            email: "alice@example.com",
            password: " secret12 ",
        });
        await service.register({
            name: " Alice ",
            email: "alice@example.com	",
            password: "secret12 ",
        });
        expect(register).toHaveBeenCalledWith({
            name: "Alice",
            email: "alice@example.com",
            password: "secret12 ",
        });
    });

    it("forgets the kept user on logout", async () => {
        const users = memoryUsers();
        const service = createSessionService(
            fakeApi(),
            memoryTokens().store,
            users.cache,
        );
        await service.login({
            email: "alice@example.com",
            password: "secret12",
        });
        expect(users.current()).toEqual(user);
        await service.logout();
        expect(users.current()).toBeNull();
    });
});

describe("mapAuthResponse", () => {
    it("falls back to the sign-up name when display_name is unset", () => {
        expect(
            mapAuthResponse({
                tokens: { access_token: "a", refresh_token: "r" },
                user: {
                    id: "u1",
                    email: "e@x.io",
                    name: "Eve",
                    display_name: null,
                },
            }).user.displayName,
        ).toBe("Eve");
    });

    it("maps snake_case DTOs and nullable fields", () => {
        expect(
            mapAuthResponse({
                tokens: { access_token: "a", refresh_token: "r" },
                user: { id: "u1", email: "e@x.io", display_name: "Eve" },
            }),
        ).toEqual({
            accessToken: "a",
            refreshToken: "r",
            user: {
                id: "u1",
                email: "e@x.io",
                username: null,
                displayName: "Eve",
                avatarUrl: null,
            },
        });
    });
});
