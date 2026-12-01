import { NetworkStateType, useNetworkState } from "expo-network";

import { useOfflineMapState } from "./use-offline-map-state";
import { useOfflineMapType } from "./use-offline-map-type";
import type { MapMode } from "../style/map-styles";

/**
 * Without network, the base map of the picked trail's offline map once on
 * the device: the native home map shows it whatever the base map chosen,
 * which it couldn't load. Null otherwise.
 */
export function useOfflineBaseMap(): MapMode | null {
    const state = useOfflineMapState();
    const type = useOfflineMapType();
    const network = useNetworkState();
    const offline =
        network.isConnected === false || network.type === NetworkStateType.NONE;
    return offline && state.status === "ready" ? type : null;
}
