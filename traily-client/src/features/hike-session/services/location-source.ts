import * as Location from "expo-location";

import type { LocationFix } from "../types";
import type { Sampling } from "./gps-sampling";

/** Whether the app may read the precise position, and why not. */
export type LocationAccess =
    | "granted"
    /** Only a position within a few kilometers: no use on a trail. */
    | "approximate"
    /** Refused, but the phone would ask again. */
    | "denied"
    /** Refused for good: only the phone's settings can change it. */
    | "blocked"
    /** The phone's own location is turned off. */
    | "disabled";

export interface LocationWatch {
    /** Whether positions still come with the app off screen. */
    background: boolean;
    stop(): void | Promise<void>;
    /**
     * Stops listening but lets the phone record, for the next launch. Without
     * it, the source can only stop.
     */
    leave?(): void;
    /**
     * Changes how often and how precisely the phone locates, without a gap.
     * Meant to be called at each fix: does nothing when already so, and tries
     * again when it couldn't.
     */
    adapt?(sampling: Sampling): Promise<void>;
}

/** Where the positions of a hike come from. */
export interface LocationSource {
    /** Tells the access; asks the user for it when `prompt`. */
    getAccess(prompt: boolean): Promise<LocationAccess>;
    /** Gives each position until the watch is stopped. */
    watch(
        onFix: (fix: LocationFix) => void,
        onError: () => void,
        sampling: Sampling,
    ): Promise<LocationWatch>;
}

export function toAccuracy({ precise }: Sampling): Location.Accuracy {
    return precise ? Location.Accuracy.Highest : Location.Accuracy.High;
}

export function toLocationFix({
    coords,
    timestamp,
}: Location.LocationObject): LocationFix {
    const { altitude, altitudeAccuracy, speed } = coords;
    // iOS marks an invalid altitude by a negative precision, Android gives 0
    // for both.
    const noAltitude =
        altitude === null ||
        (altitudeAccuracy !== null && altitudeAccuracy < 0) ||
        (altitude === 0 && !altitudeAccuracy);
    return {
        lngLat: [coords.longitude, coords.latitude],
        accuracyM: coords.accuracy ?? Infinity,
        timestamp,
        altitudeM: noAltitude ? null : altitude,
        // iOS gives -1 when it can't tell.
        speedMps: speed === null || speed < 0 ? null : speed,
    };
}

/**
 * The phone's GPS, while the app is on screen. Keeps the sampling it started
 * with: only used where the background one is refused.
 */
export const phoneLocation: LocationSource = {
    async getAccess(prompt) {
        const permission = prompt
            ? await Location.requestForegroundPermissionsAsync()
            : await Location.getForegroundPermissionsAsync();
        if (!permission.granted) {
            return permission.canAskAgain ? "denied" : "blocked";
        }
        if (
            permission.android?.accuracy === "coarse" ||
            permission.ios?.accuracy === "reduced"
        ) {
            return "approximate";
        }
        return (await Location.hasServicesEnabledAsync())
            ? "granted"
            : "disabled";
    },
    async watch(onFix, onError, sampling) {
        const subscription = await Location.watchPositionAsync(
            {
                accuracy: toAccuracy(sampling),
                timeInterval: sampling.intervalMs,
                distanceInterval: 0,
            },
            (location) => onFix(toLocationFix(location)),
            onError,
        );
        return { background: false, stop: () => subscription.remove() };
    },
};
