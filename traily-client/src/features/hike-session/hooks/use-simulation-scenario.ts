import { useSyncExternalStore } from "react";

import type { SimulationChoice } from "../services/location-simulator";
import {
    getSimulationScenario,
    subscribeSimulationScenario,
} from "../services/simulation-settings";

/** Scenario the location simulator plays, "off" for the phone's GPS. */
export function useSimulationScenario(): SimulationChoice {
    return useSyncExternalStore(
        subscribeSimulationScenario,
        getSimulationScenario,
        getSimulationScenario,
    );
}
