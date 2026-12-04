import { addNetworkStateListener } from "expo-network";
import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";

import { syncEngine } from "./instance";
import type { SyncStatus } from "./types";

/** Actions the signed-in user still has to send. */
export function useSyncStatus(): SyncStatus {
    return useSyncExternalStore(
        syncEngine.subscribe,
        syncEngine.getStatus,
        syncEngine.getStatus,
    );
}

/**
 * Sends the queue at launch, when an account signs in, when the network is
 * back and when the app returns to the foreground. Used once, by the layout
 * of the signed-in screens.
 */
export function useSyncTriggers(userId: string | null) {
    useEffect(() => {
        void syncEngine.wake();
        const network = addNetworkStateListener((state) => {
            if (state.isInternetReachable ?? state.isConnected) {
                void syncEngine.wake();
            }
        });
        const appState = AppState.addEventListener("change", (status) => {
            if (status === "active") void syncEngine.wake();
        });
        return () => {
            network.remove();
            appState.remove();
        };
    }, [userId]);
}
