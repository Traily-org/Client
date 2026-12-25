import { useEffect, useEffectEvent } from "react";

import { getElapsedMs } from "../services/hike-metrics";
import { getHikeSession, recordFix } from "../services/hike-session";
import {
    FIX_INTERVAL_MS,
    simulateFix,
    type SimulationScenario,
} from "../services/location-simulator";
import type { HikeStatus, LngLat } from "../types";

/**
 * Feeds the hike with a simulated GPS fix every second while it runs, along
 * the scenario chosen in the settings. Null leaves it to the phone's GPS.
 */
export function useSimulatedLocation(
    status: HikeStatus,
    route: LngLat[] | undefined,
    scenario: SimulationScenario | null,
) {
    const running =
        status === "running" && route !== undefined && scenario !== null;

    const tick = useEffectEvent(() => {
        if (!route || !scenario) return;
        const now = Date.now();
        const elapsedMs = getElapsedMs(getHikeSession(), now);
        // Dated as the phone's fixes are, not from the start of the hike.
        const fix = simulateFix(route, scenario, elapsedMs);
        recordFix({ ...fix, timestamp: now }, route);
    });

    useEffect(() => {
        if (!running) return;
        // A first fix right away: the walker shows up at the start.
        tick();
        const interval = setInterval(tick, FIX_INTERVAL_MS);
        return () => clearInterval(interval);
    }, [running]);
}
