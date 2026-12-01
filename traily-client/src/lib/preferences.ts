import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

/**
 * Settings kept on the device between launches (AsyncStorage; the browser's
 * local storage on the web). Loaded once at launch: the root layout waits
 * for them, so the screens read them synchronously. Nothing secret here:
 * the tokens go to `secure-storage`.
 */

const KEY_PREFIX = "traily.preference.";

let loaded = false;
const stored = new Map<string, string>();
const readyListeners = new Set<() => void>();

async function load() {
    try {
        const keys = (await AsyncStorage.getAllKeys()).filter((key) =>
            key.startsWith(KEY_PREFIX),
        );
        for (const [key, value] of await AsyncStorage.multiGet(keys)) {
            if (value !== null) stored.set(key.slice(KEY_PREFIX.length), value);
        }
    } catch (error) {
        // Unreadable storage: the defaults apply.
        if (__DEV__) console.log(`[preferences] not loaded: ${String(error)}`);
    }
    loaded = true;
    readyListeners.forEach((listener) => listener());
}
void load();

function subscribeReady(listener: () => void) {
    readyListeners.add(listener);
    return () => {
        readyListeners.delete(listener);
    };
}

function isReady() {
    return loaded;
}

/** Whether the stored settings are loaded, for the app to wait for. */
export function usePreferencesReady(): boolean {
    return useSyncExternalStore(subscribeReady, isReady, isReady);
}

/** A setting kept on the device, read and changed anywhere. */
export interface Preference<T> {
    get: () => T;
    set: (value: T) => void;
    subscribe: (listener: () => void) => () => void;
}

/**
 * A setting stored under `key`, `fallback` until chosen. `parse` takes the
 * stored value back, undefined when it's no longer valid (a value removed
 * from the app): the fallback then applies.
 */
export function createPreference<T>(
    key: string,
    fallback: T,
    parse: (stored: unknown) => T | undefined,
): Preference<T> {
    // Undefined until read from the storage, or set.
    let value: T | undefined;
    const listeners = new Set<() => void>();

    function read(): T | undefined {
        const raw = stored.get(key);
        if (raw === undefined) return undefined;
        try {
            return parse(JSON.parse(raw));
        } catch {
            return undefined;
        }
    }

    // Loaded after a screen read the fallback: it reads again.
    readyListeners.add(() => listeners.forEach((listener) => listener()));

    return {
        get() {
            if (value === undefined && loaded) {
                const saved = read();
                value = saved === undefined ? fallback : saved;
            }
            return value === undefined ? fallback : value;
        },
        set(next) {
            if (next === value) return;
            value = next;
            listeners.forEach((listener) => listener());
            AsyncStorage.setItem(KEY_PREFIX + key, JSON.stringify(next)).catch(
                (error: unknown) => {
                    if (__DEV__) {
                        console.log(
                            `[preferences] ${key} not saved: ${String(error)}`,
                        );
                    }
                },
            );
        },
        subscribe(listener) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
    };
}

/** The current value of a setting, redrawn when it changes. */
export function usePreference<T>(preference: Preference<T>): T {
    return useSyncExternalStore(
        preference.subscribe,
        preference.get,
        preference.get,
    );
}

/** Parser of a setting among fixed values. */
export function oneOf<const T extends readonly unknown[]>(
    values: T,
): (stored: unknown) => T[number] | undefined {
    return (stored) =>
        values.includes(stored) ? (stored as T[number]) : undefined;
}

/** Parser of an on/off setting. */
export function isBoolean(stored: unknown): boolean | undefined {
    return typeof stored === "boolean" ? stored : undefined;
}
