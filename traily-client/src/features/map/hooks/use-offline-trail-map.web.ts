import type { OfflineTrail } from "./use-offline-trail-map";

/**
 * No offline maps on the web, kept for development: the state stays idle
 * and nothing is offered. Same API as the native hook.
 */
export function useOfflineTrailMap(trail: OfflineTrail | null) {
    void trail;
}
