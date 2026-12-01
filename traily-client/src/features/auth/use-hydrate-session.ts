import { addNetworkStateListener } from "expo-network";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { AppState } from "react-native";

import { session } from "./instance";

/**
 * Restores the stored session, keeping the splash visible until it is known.
 * A session restored offline is checked again when the network comes back or
 * the app returns to the foreground.
 */
export function useHydrateSession() {
    useEffect(() => {
        session.hydrate().finally(SplashScreen.hide);
        const network = addNetworkStateListener((state) => {
            if (state.isInternetReachable ?? state.isConnected) {
                session.revalidate();
            }
        });
        const appState = AppState.addEventListener("change", (status) => {
            if (status === "active") session.revalidate();
        });
        return () => {
            network.remove();
            appState.remove();
        };
    }, []);
}
