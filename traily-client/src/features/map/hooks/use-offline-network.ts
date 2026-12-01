import { useSyncExternalStore } from "react";

import type { OfflineMapNetwork } from "../services/offline-map-state";

/** Networks the offline maps may download over, in display order. */
export const OFFLINE_NETWORK_OPTIONS: readonly {
    value: OfflineMapNetwork;
    label: string;
}[] = [
    { value: "wifi", label: "Wi-Fi seulement" },
    { value: "any", label: "Wi-Fi et données mobiles" },
];

// Shared by the map and the settings screen. In memory only: back to the
// default on each app launch until the app has a persisted store. Wi-Fi by
// default: a trail's map weighs tens of megabytes.
let current: OfflineMapNetwork = "wifi";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

function getNetwork() {
    return current;
}

export function setOfflineNetwork(network: OfflineMapNetwork) {
    if (network === current) return;
    current = network;
    listeners.forEach((listener) => listener());
}

/** Network the offline maps may download over, chosen in the settings. */
export function useOfflineNetwork(): OfflineMapNetwork {
    return useSyncExternalStore(subscribe, getNetwork, getNetwork);
}
