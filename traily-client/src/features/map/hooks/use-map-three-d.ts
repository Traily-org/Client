import { useSyncExternalStore } from "react";

// Shared by the native maps and the settings screen. In memory only: back
// to the default on each app launch until the app has a persisted store.
let currentThreeD = true;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

function getThreeD() {
    return currentThreeD;
}

export function setMapThreeD(threeD: boolean) {
    if (threeD === currentThreeD) return;
    currentThreeD = threeD;
    listeners.forEach((listener) => listener());
}

/**
 * Whether the native maps raise the terrain in 3D, on by default. Off, they
 * stay flat, during a hike too. The web map never does.
 */
export function useMapThreeD(): boolean {
    return useSyncExternalStore(subscribe, getThreeD, getThreeD);
}
