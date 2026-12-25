import { useEffect, useEffectEvent, useSyncExternalStore } from "react";
import { AppState } from "react-native";

import { useSimulatedLocation } from "./use-simulated-location";
import { useSimulationScenario } from "./use-simulation-scenario";
import {
    hikeLocation,
    type HikeLocationStatus,
} from "../services/hike-location";
import type { HikeSession, HikeStatus, LngLat } from "../types";

export function useHikeLocationStatus(): HikeLocationStatus {
    return useSyncExternalStore(
        hikeLocation.subscribe,
        hikeLocation.getStatus,
        hikeLocation.getStatus,
    );
}

/**
 * Feeds the hike with positions while it runs: the phone's GPS, off while
 * paused, or the walk simulated in development. Back in the app after a
 * problem, tries again: the user may come from the phone's settings.
 */
export function useHikeLocation(
    status: HikeStatus,
    route: LngLat[] | undefined,
) {
    const scenario = useSimulationScenario();
    const simulated = scenario !== "off";
    useSimulatedLocation(status, route, simulated ? scenario : null);

    const recording = status === "running" && route !== undefined && !simulated;
    const start = useEffectEvent(() => {
        if (route) hikeLocation.start(route);
    });

    useEffect(() => {
        if (!recording) return;
        start();
        const appState = AppState.addEventListener("change", (state) => {
            if (state === "active") hikeLocation.recheck();
        });
        return () => {
            appState.remove();
            hikeLocation.stop();
        };
    }, [recording]);

    useEffect(() => {
        if (route) hikeLocation.setRoute(route);
    }, [route]);
}

/** Current speed, in m/s, null while paused or without a GPS signal. */
export function useLiveSpeed(session: HikeSession): number | null {
    const location = useHikeLocationStatus();
    const simulated = useSimulationScenario() !== "off";
    const live =
        session.status === "running" && (simulated || location === "tracking");
    return live ? session.tracking.speedMps : null;
}
