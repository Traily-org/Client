import { createPreference, oneOf, usePreference } from "@/lib/preferences";

import type { OfflineMapNetwork } from "../services/offline-map-state";

/** Networks the offline maps may download over, in display order. */
export const OFFLINE_NETWORK_OPTIONS: readonly {
    value: OfflineMapNetwork;
    label: string;
}[] = [
    { value: "wifi", label: "Wi-Fi seulement" },
    { value: "any", label: "Wi-Fi et données mobiles" },
];

// Shared by the map and the settings screen, kept on the device between
// launches. Wi-Fi by default: a trail's map weighs tens of megabytes.
const offlineNetwork = createPreference<OfflineMapNetwork>(
    "offlineNetwork",
    "wifi",
    oneOf(["wifi", "any"] as const),
);

export function setOfflineNetwork(network: OfflineMapNetwork) {
    offlineNetwork.set(network);
}

/** Network the offline maps may download over, chosen in the settings. */
export function useOfflineNetwork(): OfflineMapNetwork {
    return usePreference(offlineNetwork);
}
