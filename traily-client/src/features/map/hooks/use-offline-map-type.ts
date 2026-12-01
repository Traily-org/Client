import { createPreference, oneOf, usePreference } from "@/lib/preferences";

import type { MapMode } from "../style/map-styles";

// Base map of the trail maps downloaded for offline use: chosen the first
// time one is offered, changed in the settings since, kept on the device.
// Null until chosen.
const offlineMapType = createPreference<MapMode | null>(
    "offlineMapType",
    null,
    oneOf(["topo", "satellite", null] as const),
);

export function setOfflineMapType(mode: MapMode) {
    offlineMapType.set(mode);
}

/**
 * Base map downloaded for offline use, null until chosen (the first offer
 * asks for it).
 */
export function useOfflineMapType(): MapMode | null {
    return usePreference(offlineMapType);
}
