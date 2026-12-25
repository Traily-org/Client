import { Platform } from "react-native";

import type { SimulationChoice } from "./location-simulator";

// Scenario played by the location simulator, chosen in the settings. In
// memory only. The phone's GPS unless one is chosen, except on the web, which
// only serves development.
let scenario: SimulationChoice = Platform.OS === "web" ? "follow" : "off";
const listeners = new Set<() => void>();

export function subscribeSimulationScenario(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function getSimulationScenario(): SimulationChoice {
    return scenario;
}

/** Applies at once, even mid-hike: the walker jumps to the new path. */
export function setSimulationScenario(next: SimulationChoice) {
    if (next === scenario) return;
    scenario = next;
    listeners.forEach((listener) => listener());
}
