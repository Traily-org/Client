import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { AppState, PermissionsAndroid, Platform } from "react-native";

import { getDatabase } from "@/lib/db";
import { mapOverlayColors } from "@/constants/theme-colors";

import type { LocationFix } from "../types";
import { BACKGROUND_BATCH_MS, type Sampling } from "./gps-sampling";
import { createHikeStorage } from "./hike-storage";
import {
    type LocationSource,
    phoneLocation,
    toAccuracy,
    toLocationFix,
} from "./location-source";

/** Kept by the phone between two launches: never rename it. */
export const TRACKING_TASK = "traily-hike-tracking";

const TRACKING_OPTIONS: Location.LocationTaskOptions = {
    // Even without moving: a silent GPS looks like a lost signal.
    distanceInterval: 0,
    deferredUpdatesInterval: BACKGROUND_BATCH_MS,
    activityType: Location.ActivityType.Fitness,
    // iOS would stop at a long break, and not start again by itself.
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    // Android goes on with the app off screen, without the permission to
    // locate at any time, as long as this notification shows.
    foregroundService: {
        notificationTitle: "Randonnée en cours",
        notificationBody: "Traily enregistre ta trace.",
        notificationColor: mapOverlayColors.accent,
        // Swiping the app away doesn't end the hike.
        killServiceOnDestroy: false,
    },
};

/** Who takes the fixes: the current watch, null while the app is closed. */
let listener: ((fix: LocationFix) => void) | null = null;

/** Keeps the fixes for the next launch; false when no hike is running. */
type FixInbox = (fixes: LocationFix[]) => Promise<boolean>;

let inbox: FixInbox = async (fixes) => {
    const db = await getDatabase();
    return db ? createHikeStorage(db).appendFixes(fixes) : false;
};

/** Replaces where the fixes received without the app are kept. */
export function setFixInbox(next: FixInbox) {
    inbox = next;
}

// Starting and stopping take the phone a while: one at a time, in order.
let lastChange: Promise<unknown> = Promise.resolve();

function inTurn(change: () => Promise<void>): Promise<void> {
    const result = lastChange.then(change);
    lastChange = result.catch(() => {});
    return result;
}

function log(message: string, error: unknown) {
    if (__DEV__) console.log(`[hike] ${message}: ${String(error)}`);
}

/**
 * Starts the task, or changes the options of the running one in place: the
 * phone keeps its notification and the fixes it hasn't given yet.
 */
function turnOn(sampling: Sampling): Promise<void> {
    return Location.startLocationUpdatesAsync(TRACKING_TASK, {
        ...TRACKING_OPTIONS,
        accuracy: toAccuracy(sampling),
        timeInterval: sampling.intervalMs,
    });
}

/** Android refuses to change the task unless the app is on screen. */
function canAdapt(): boolean {
    return Platform.OS !== "android" || AppState.currentState === "active";
}

/** Turns the GPS off, unless a watch took over meanwhile. */
function turnOff(): Promise<void> {
    return inTurn(async () => {
        if (listener) return;
        try {
            if (await Location.hasStartedLocationUpdatesAsync(TRACKING_TASK)) {
                await Location.stopLocationUpdatesAsync(TRACKING_TASK);
            }
        } catch (error) {
            log("GPS not turned off", error);
        }
    });
}

/**
 * Takes the positions the phone gives, app on screen or not. The phone may
 * start the app only for this, without any screen: the fixes then wait in the
 * database. Its errors are left out: it keeps trying by itself, and
 * hike-location tells when the signal is lost.
 */
export async function handleTrackingTask({
    data,
    error,
}: Pick<
    TaskManager.TaskManagerTaskBody<{
        locations: Location.LocationObject[];
    } | null>,
    "data" | "error"
>): Promise<void> {
    if (error || !data) return;
    const fixes = data.locations.map(toLocationFix);
    if (listener) {
        fixes.forEach(listener);
        return;
    }
    try {
        // Left on by an app that was killed, after the hike it was for.
        if (!(await inbox(fixes))) await turnOff();
    } catch (failure) {
        log("fixes not kept", failure);
    }
}

TaskManager.defineTask(TRACKING_TASK, handleTrackingTask);

/**
 * Android 13 and up only shows the notification of the recording once
 * allowed. Refusing it doesn't prevent the recording.
 */
async function askForNotification() {
    if (Platform.OS !== "android" || Platform.Version < 33) return;
    try {
        await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        );
    } catch (error) {
        log("notification not asked for", error);
    }
}

/**
 * The phone's GPS, which goes on with the screen locked or the app off
 * screen. Where the phone refuses it, on screen only.
 *
 * "While using the app" is enough: the recording always starts with the app on
 * screen, and shows (notification on Android, indicator on iOS).
 */
export const backgroundLocation: LocationSource = {
    async getAccess(prompt) {
        const access = await phoneLocation.getAccess(prompt);
        if (prompt && access === "granted") await askForNotification();
        return access;
    },
    async watch(onFix, onError, sampling) {
        if (Platform.OS === "web") {
            return phoneLocation.watch(onFix, onError, sampling);
        }
        listener = onFix;
        function release() {
            if (listener === onFix) listener = null;
        }
        try {
            await inTurn(() => turnOn(sampling));
        } catch (error) {
            log("no recording in background", error);
            release();
            return phoneLocation.watch(onFix, onError, sampling);
        }
        let applied = sampling;
        return {
            background: true,
            leave: release,
            adapt: (next) =>
                inTurn(async () => {
                    // Stopped or replaced meanwhile: must not turn it on.
                    if (listener !== onFix) return;
                    if (next === applied || !canAdapt()) return;
                    try {
                        await turnOn(next);
                        applied = next;
                    } catch (error) {
                        log("sampling not changed", error);
                    }
                }),
            stop() {
                release();
                return turnOff();
            },
        };
    },
};
