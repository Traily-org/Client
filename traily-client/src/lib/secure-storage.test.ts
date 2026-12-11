import type { User } from "@/types/user";

import type * as SecureStorage from "./secure-storage";

const USER: User = {
    id: "u1",
    email: "ada@example.com",
    username: "ada",
    displayName: "Ada",
    avatarUrl: null,
};

// The phone's keychain, in memory.
const mockKeychain = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
    getItemAsync: jest.fn(async (key: string) => mockKeychain.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
        mockKeychain.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
        mockKeychain.delete(key);
    }),
}));

// The browser's storage, in memory.
const browser = new Map<string, string>();
const localStorageStub = {
    getItem: (key: string) => browser.get(key) ?? null,
    setItem: (key: string, value: string) => {
        browser.set(key, value);
    },
    removeItem: (key: string) => {
        browser.delete(key);
    },
};

/** The module as loaded on `os`, which picks its store once. */
function loadOn(os: "ios" | "web"): typeof SecureStorage {
    let loaded: typeof SecureStorage | undefined;
    jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        require("react-native").Platform.OS = os;
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        loaded = require("./secure-storage");
    });
    return loaded!;
}

describe.each([
    ["the phone", "ios", mockKeychain],
    ["the web", "web", browser],
] as const)("secure storage on %s", (_name, os, backing) => {
    let storage: typeof SecureStorage;

    beforeAll(() => {
        (globalThis as { localStorage?: unknown }).localStorage =
            localStorageStub;
        storage = loadOn(os);
    });
    afterAll(() => {
        delete (globalThis as { localStorage?: unknown }).localStorage;
    });
    beforeEach(() => {
        mockKeychain.clear();
        browser.clear();
    });

    it("keeps the session's tokens until cleared", async () => {
        const tokens = { accessToken: "access", refreshToken: "refresh" };

        await storage.secureTokenStore.set(tokens);
        expect(await storage.secureTokenStore.get()).toEqual(tokens);
        expect(backing.size).toBe(2);

        await storage.secureTokenStore.clear();
        expect(await storage.secureTokenStore.get()).toBeNull();
        expect(backing.size).toBe(0);
    });

    it("has no session with one of the two tokens missing", async () => {
        await storage.secureTokenStore.set({
            accessToken: "access",
            refreshToken: "refresh",
        });
        backing.delete("traily.refreshToken");

        expect(await storage.secureTokenStore.get()).toBeNull();
    });

    it("keeps the last signed-in user until cleared", async () => {
        expect(await storage.secureUserCache.get()).toBeNull();

        await storage.secureUserCache.set(USER);
        expect(await storage.secureUserCache.get()).toEqual(USER);

        await storage.secureUserCache.clear();
        expect(await storage.secureUserCache.get()).toBeNull();
    });

    it.each([
        ["unreadable", "{not json"],
        ["not an object", '"ada"'],
        ["without an email", JSON.stringify({ id: "u1" })],
        [
            "with a wrong id",
            JSON.stringify({ id: 1, email: "ada@example.com" }),
        ],
    ])("treats a kept user %s as no user", async (_case, text) => {
        backing.set("traily.user", text);

        expect(await storage.secureUserCache.get()).toBeNull();
    });
});
