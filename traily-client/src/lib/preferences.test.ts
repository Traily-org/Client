import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";

import {
    createPreference,
    isBoolean,
    oneOf,
    usePreference,
    usePreferencesReady,
} from "./preferences";

type PreferencesModule = typeof import("./preferences");

/**
 * The preferences module as on launch, with `stored` on the device: it
 * loads them as it's imported. Its own copy: no hooks from it (they would
 * use another React).
 */
async function launchWith(stored: Record<string, string>) {
    await AsyncStorage.clear();
    await AsyncStorage.multiSet(Object.entries(stored));
    let preferences!: PreferencesModule;
    jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        preferences = require("./preferences");
    });
    return preferences;
}

/** Resolves once the stored settings are loaded: their readers are told. */
function loaded(preference: { subscribe: (listener: () => void) => void }) {
    return new Promise<void>((resolve) => preference.subscribe(resolve));
}

describe("preferences", () => {
    it("reads the settings kept on the device once loaded", async () => {
        const preferences = await launchWith({
            "traily.preference.theme": JSON.stringify("dark"),
        });
        const theme = preferences.createPreference(
            "theme",
            "system",
            preferences.oneOf(["system", "light", "dark"] as const),
        );
        await loaded(theme);
        expect(theme.get()).toBe("dark");
    });

    it("falls back on a value the app no longer offers, or unreadable", async () => {
        const preferences = await launchWith({
            "traily.preference.mode": JSON.stringify("trail"),
            "traily.preference.threeD": "{not json",
        });
        const mode = preferences.createPreference(
            "mode",
            "satellite",
            preferences.oneOf(["topo", "satellite"] as const),
        );
        const threeD = preferences.createPreference(
            "threeD",
            true,
            preferences.isBoolean,
        );
        await loaded(mode);
        expect(mode.get()).toBe("satellite");
        expect(threeD.get()).toBe(true);
    });

    it("keeps null as a choice of its own", async () => {
        const preferences = await launchWith({
            "traily.preference.type": JSON.stringify(null),
        });
        const type = preferences.createPreference(
            "type",
            "topo" as "topo" | "satellite" | null,
            preferences.oneOf(["topo", "satellite", null] as const),
        );
        await loaded(type);
        expect(type.get()).toBeNull();
    });

    it("tells the app when the settings are loaded", async () => {
        const ready = renderHook(() => usePreferencesReady());
        await waitFor(() => expect(ready.result.current).toBe(true));
    });

    it("keeps a change on the device and tells who reads it", async () => {
        const threeD = createPreference("threeDKept", true, isBoolean);
        const reader = renderHook(() => usePreference(threeD));
        expect(reader.result.current).toBe(true);

        act(() => threeD.set(false));
        expect(reader.result.current).toBe(false);
        await waitFor(async () =>
            expect(
                await AsyncStorage.getItem("traily.preference.threeDKept"),
            ).toBe("false"),
        );
        // The same value again: nothing to tell, nothing to write.
        act(() => threeD.set(false));
        expect(oneOf(["a"] as const)("b")).toBeUndefined();
    });
});
