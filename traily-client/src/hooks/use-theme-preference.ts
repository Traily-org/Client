import { createPreference, oneOf, usePreference } from "@/lib/preferences";

/** Theme chosen by the user. "system" follows the device. */
export type ThemePreference = "system" | "light" | "dark";

// Kept on the device between launches.
const themePreference = createPreference<ThemePreference>(
    "theme",
    "system",
    oneOf(["system", "light", "dark"] as const),
);

/** Changes the theme of the whole app. */
export function setThemePreference(preference: ThemePreference) {
    themePreference.set(preference);
}

/** Theme chosen by the user, "system" by default. */
export function useThemePreference(): ThemePreference {
    return usePreference(themePreference);
}
