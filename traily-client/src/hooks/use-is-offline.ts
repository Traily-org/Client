import { NetworkStateType, useNetworkState } from "expo-network";
import { useEffect, useState } from "react";

/** A cut shorter than this isn't shown: the network often blinks. */
export const OFFLINE_DELAY_MS = 2_000;

/** Whether the phone has been without internet for a moment. */
export function useIsOffline(): boolean {
    const { isConnected, isInternetReachable, type } = useNetworkState();
    const cut =
        isConnected === false ||
        isInternetReachable === false ||
        type === NetworkStateType.NONE;
    const [lasts, setLasts] = useState(false);

    useEffect(() => {
        if (!cut) return;
        const timer = setTimeout(() => setLasts(true), OFFLINE_DELAY_MS);
        return () => {
            clearTimeout(timer);
            setLasts(false);
        };
    }, [cut]);

    return cut && lasts;
}
