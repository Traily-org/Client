import { useLowPowerMode } from "expo-battery";

import { createPreference, oneOf, usePreference } from "@/lib/preferences";

/**
 * Battery saver chosen by the user. "auto" follows the phone's own power
 * saver (Low Power Mode on iOS, Battery Saver on Android).
 */
export type BatterySaverPreference = "auto" | "on" | "off";

// Kept on the device between launches.
const batterySaverPreference = createPreference<BatterySaverPreference>(
    "batterySaver",
    "auto",
    oneOf(["auto", "on", "off"] as const),
);

export function setBatterySaverPreference(preference: BatterySaverPreference) {
    batterySaverPreference.set(preference);
}

/** Battery saver chosen in the settings, "auto" by default. */
export function useBatterySaverPreference(): BatterySaverPreference {
    return usePreference(batterySaverPreference);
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
