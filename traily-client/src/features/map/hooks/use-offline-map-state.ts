import { useSyncExternalStore } from "react";

import {
    getOfflineMapState,
    type OfflineMapState,
    subscribeOfflineMapState,
} from "../services/offline-map-state";

/** Offline map of the picked trail: downloading, ready, failed or idle. */
export function useOfflineMapState(): OfflineMapState {
    return useSyncExternalStore(
        subscribeOfflineMapState,
        getOfflineMapState,
        getOfflineMapState,
    );
}
