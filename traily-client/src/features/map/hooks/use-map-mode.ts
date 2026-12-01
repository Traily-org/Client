import { createPreference, oneOf, usePreference } from "@/lib/preferences";

import type { MapMode } from "../style/map-styles";

/** Base maps offered in the settings, in display order. */
export const MAP_MODE_OPTIONS: readonly { value: MapMode; label: string }[] = [
    { value: "topo", label: "Relief" },
    { value: "satellite", label: "Satellite" },
];

// Shared by the map and the settings screen, kept on the device between
// launches.
const mapMode = createPreference<MapMode>(
    "mapMode",
    "satellite",
    oneOf(["topo", "satellite"] as const),
);

export function setMapMode(mode: MapMode) {
    mapMode.set(mode);
}

/** Base map chosen in the settings. */
export function useMapMode(): MapMode {
    return usePreference(mapMode);
}
