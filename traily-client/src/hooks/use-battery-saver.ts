import { useLowPowerMode } from "expo-battery";
import { useSyncExternalStore } from "react";

/**
 * Battery saver chosen by the user. "auto" follows the phone's own power
 * saver (Low Power Mode on iOS, Battery Saver on Android).
 */
export type BatterySaverPreference = "auto" | "on" | "off";

// In memory only: back to "auto" on each launch until the app can persist
// settings on the device.
let currentPreference: BatterySaverPreference = "auto";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

function getPreference() {
    return currentPreference;
}

export function setBatterySaverPreference(preference: BatterySaverPreference) {
    if (preference === currentPreference) return;
    currentPreference = preference;
    listeners.forEach((listener) => listener());
}

/** Battery saver chosen in the settings, "auto" by default. */
export function useBatterySaverPreference(): BatterySaverPreference {
    return useSyncExternalStore(subscribe, getPreference, getPreference);
}

/**
 * Whether the app saves battery right now: turned on in the settings, or
 * left on "auto" while the phone's power saver is on.
 */
export function useBatterySaver(): boolean {
    const preference = useBatterySaverPreference();
    const lowPowerMode = useLowPowerMode();
    return preference === "on" || (preference === "auto" && lowPowerMode);
}
