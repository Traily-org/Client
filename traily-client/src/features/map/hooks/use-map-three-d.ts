import { createPreference, isBoolean, usePreference } from "@/lib/preferences";

// Shared by the native maps and the settings screen, kept on the device
// between launches.
const mapThreeD = createPreference("mapThreeD", true, isBoolean);

export function setMapThreeD(threeD: boolean) {
    mapThreeD.set(threeD);
}

/**
 * Whether the native maps raise the terrain in 3D, on by default. Off, they
 * stay flat, during a hike too. The web map never does.
 */
export function useMapThreeD(): boolean {
    return usePreference(mapThreeD);
}
