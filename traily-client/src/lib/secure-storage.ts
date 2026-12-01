import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import type { Tokens, TokenStore } from "@/lib/api/client";
import type { User } from "@/types/user";

const ACCESS_KEY = "traily.accessToken";
const REFRESH_KEY = "traily.refreshToken";
const USER_KEY = "traily.user";

// shortcut: expo-secure-store has no web implementation, so the web build
// keeps tokens in localStorage (readable by any script on the page); fine for
// dev previews, revisit if the web build ever ships to users.
const webTokenStore: TokenStore = {
    async get() {
        const accessToken = localStorage.getItem(ACCESS_KEY);
        const refreshToken = localStorage.getItem(REFRESH_KEY);
        return accessToken && refreshToken
            ? { accessToken, refreshToken }
            : null;
    },
    async set(tokens: Tokens) {
        localStorage.setItem(ACCESS_KEY, tokens.accessToken);
        localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
    },
    async clear() {
        localStorage.removeItem(ACCESS_KEY);
        localStorage.removeItem(REFRESH_KEY);
    },
};

const nativeTokenStore: TokenStore = {
    async get() {
        const [accessToken, refreshToken] = await Promise.all([
            SecureStore.getItemAsync(ACCESS_KEY),
            SecureStore.getItemAsync(REFRESH_KEY),
        ]);
        return accessToken && refreshToken
            ? { accessToken, refreshToken }
            : null;
    },
    async set(tokens: Tokens) {
        await Promise.all([
            SecureStore.setItemAsync(ACCESS_KEY, tokens.accessToken),
            SecureStore.setItemAsync(REFRESH_KEY, tokens.refreshToken),
        ]);
    },
    async clear() {
        await Promise.all([
            SecureStore.deleteItemAsync(ACCESS_KEY),
            SecureStore.deleteItemAsync(REFRESH_KEY),
        ]);
    },
};

export const secureTokenStore: TokenStore =
    Platform.OS === "web" ? webTokenStore : nativeTokenStore;

/** Last signed-in user, to restore the session when offline at startup. */
export interface UserCache {
    get(): Promise<User | null>;
    set(user: User): Promise<void>;
    clear(): Promise<void>;
}

function readUser(text: string | null): User | null {
    if (!text) return null;
    try {
        const value: unknown = JSON.parse(text);
        if (
            typeof value === "object" &&
            value !== null &&
            "id" in value &&
            "email" in value &&
            typeof value.id === "string" &&
            typeof value.email === "string"
        ) {
            return value as User;
        }
    } catch {
        // Unreadable entry: treated as no cached user.
    }
    return null;
}

const webUserCache: UserCache = {
    async get() {
        return readUser(localStorage.getItem(USER_KEY));
    },
    async set(user) {
        localStorage.setItem(USER_KEY, JSON.stringify(user));
    },
    async clear() {
        localStorage.removeItem(USER_KEY);
    },
};

const nativeUserCache: UserCache = {
    async get() {
        return readUser(await SecureStore.getItemAsync(USER_KEY));
    },
    async set(user) {
        await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user));
    },
    async clear() {
        await SecureStore.deleteItemAsync(USER_KEY);
    },
};

export const secureUserCache: UserCache =
    Platform.OS === "web" ? webUserCache : nativeUserCache;
