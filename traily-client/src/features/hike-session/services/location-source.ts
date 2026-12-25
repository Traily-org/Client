import * as Location from "expo-location";

import type { LocationFix } from "../types";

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

/**
 * Where the positions of a hike come from. The background tracking (TRA-77)
 * can provide its own without changing what listens to it.
 */
export interface LocationSource {
    /** Tells the access; asks the user for it when `prompt`. */
    getAccess(prompt: boolean): Promise<LocationAccess>;
    /** Gives each position until the returned function is called. */
    watch(
        onFix: (fix: LocationFix) => void,
        onError: () => void,
    ): Promise<() => void>;
}

/** A fix a second while walking (Android; iOS decides by itself). */
const WATCH_INTERVAL_MS = 1000;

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

/** The phone's GPS, while the app is on screen. */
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
    async watch(onFix, onError) {
        const subscription = await Location.watchPositionAsync(
            {
                accuracy: Location.Accuracy.Highest,
                timeInterval: WATCH_INTERVAL_MS,
                distanceInterval: 0,
            },
            (location) => onFix(toLocationFix(location)),
            onError,
        );
        return () => subscription.remove();
    },
};
