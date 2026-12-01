/**
 * Offline map of the picked trail:
 * - `idle`: no trail picked, or no offline maps (web);
 * - `absent`: not on the device, nor asked for: the walker may download it;
 * - `downloading`: `percentage` done, 0-100;
 * - `waiting`: for Wi-Fi (mobile data not allowed in the settings), or for
 *   any network;
 * - `ready`: the map works without network along the trail;
 * - `failed`: the download stopped (no network, no access to the tiles).
 */
export type OfflineMapState =
    | { status: "idle" }
    | { status: "absent" }
    | { status: "downloading"; percentage: number }
    | { status: "waiting"; network: OfflineMapNetwork }
    | { status: "ready" }
    | { status: "failed" };

/** Network an offline map waits for to download. */
export type OfflineMapNetwork = "wifi" | "any";

export const OFFLINE_MAP_IDLE: OfflineMapState = { status: "idle" };

let state: OfflineMapState = OFFLINE_MAP_IDLE;
const listeners = new Set<() => void>();

export function getOfflineMapState(): OfflineMapState {
    return state;
}

export function setOfflineMapState(next: OfflineMapState) {
    state = next;
    listeners.forEach((listener) => listener());
}

export function subscribeOfflineMapState(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}
