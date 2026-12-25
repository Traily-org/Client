import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { AppState, PermissionsAndroid, Platform } from "react-native";

import appConfig from "../../../../app.json";
import type { LocationFix } from "../types";
import {
    backgroundLocation,
    handleTrackingTask,
    setFixInbox,
    TRACKING_TASK,
} from "./background-location";
import { BACKGROUND_BATCH_MS, SAMPLING } from "./gps-sampling";

const location = jest.mocked(Location);
const defineTask = jest.mocked(TaskManager.defineTask);

const GRANTED = {
    granted: true,
    canAskAgain: true,
    expires: "never",
    status: "granted",
} as Location.LocationPermissionResponse;

function position(timestamp: number): Location.LocationObject {
    return {
        coords: {
            latitude: 45.8,
            longitude: 6.1,
            altitude: 900,
            accuracy: 5,
            altitudeAccuracy: 3,
            heading: 0,
            speed: 1,
        },
        timestamp,
    };
}

const watchWith = (onFix: (fix: LocationFix) => void) =>
    backgroundLocation.watch(onFix, jest.fn(), SAMPLING.normal.walking);

const receive = (...timestamps: number[]) =>
    handleTrackingTask({
        data: { locations: timestamps.map(position) },
        error: null,
    });

describe("background location", () => {
    const inbox = jest.fn<Promise<boolean>, [LocationFix[]]>();

    beforeAll(() => {
        // Defined as the module loads: the phone may start the app for it.
        expect(defineTask).toHaveBeenCalledWith(
            TRACKING_TASK,
            handleTrackingTask,
        );
    });
    beforeEach(() => {
        jest.clearAllMocks();
        inbox.mockResolvedValue(true);
        setFixInbox(inbox);
        location.hasStartedLocationUpdatesAsync.mockResolvedValue(true);
    });
    afterEach(() => jest.restoreAllMocks());

    // Android closes the app at the first fix without it: `expo-task-manager`
    // schedules jobs that outlive a restart, but doesn't ask for it itself.
    it("has the Android permission its jobs need", () => {
        expect(appConfig.expo.android.permissions).toContain(
            "android.permission.RECEIVE_BOOT_COMPLETED",
        );
    });

    it("keeps recording with a notification, in one stream of fixes", async () => {
        const fixes: number[] = [];
        const watch = await backgroundLocation.watch(
            (fix) => fixes.push(fix.timestamp),
            jest.fn(),
            SAMPLING.normal.walking,
        );
        expect(watch.background).toBe(true);
        const [task, options] =
            location.startLocationUpdatesAsync.mock.calls[0];
        expect(task).toBe(TRACKING_TASK);
        expect(options).toMatchObject({
            pausesUpdatesAutomatically: false,
            showsBackgroundLocationIndicator: true,
            foregroundService: { notificationTitle: "Randonnée en cours" },
        });
        expect(location.watchPositionAsync).not.toHaveBeenCalled();

        await receive(1, 2);
        expect(fixes).toEqual([1, 2]);
        expect(inbox).not.toHaveBeenCalled();

        await watch.stop();
        expect(location.stopLocationUpdatesAsync).toHaveBeenCalledWith(
            TRACKING_TASK,
        );
        await receive(3);
        expect(fixes).toEqual([1, 2]);
    });

    it("leaves the GPS on for an app that closes", async () => {
        const onFix = jest.fn();
        const watch = await watchWith(onFix);
        watch.leave?.();
        await receive(1);
        expect(onFix).not.toHaveBeenCalled();
        expect(inbox).toHaveBeenCalledTimes(1);
        expect(location.stopLocationUpdatesAsync).not.toHaveBeenCalled();
    });

    it("keeps the fixes for later when the app isn't there to take them", async () => {
        await receive(1, 2);
        expect(inbox.mock.calls[0][0].map((fix) => fix.timestamp)).toEqual([
            1, 2,
        ]);
        expect(location.stopLocationUpdatesAsync).not.toHaveBeenCalled();
    });

    it("turns the GPS off when no hike runs any more", async () => {
        inbox.mockResolvedValue(false);
        await receive(1);
        expect(location.stopLocationUpdatesAsync).toHaveBeenCalled();
    });

    it("goes on when the fixes can't be kept this time", async () => {
        const log = jest.spyOn(console, "log").mockImplementation(() => {});
        inbox.mockRejectedValue(new Error("locked"));
        await receive(1);
        expect(location.stopLocationUpdatesAsync).not.toHaveBeenCalled();
        expect(log).toHaveBeenCalled();
    });

    it("ignores the errors of the phone: it keeps trying by itself", async () => {
        await handleTrackingTask({
            data: null,
            error: { code: 0, message: "unknown location" },
        });
        expect(inbox).not.toHaveBeenCalled();
        expect(location.stopLocationUpdatesAsync).not.toHaveBeenCalled();
    });

    it("doesn't let an older watch turn off the one that replaced it", async () => {
        const first = await watchWith(jest.fn());
        const onFix = jest.fn();
        const second = await watchWith(onFix);
        await first.stop();
        expect(location.stopLocationUpdatesAsync).not.toHaveBeenCalled();
        await receive(1);
        expect(onFix).toHaveBeenCalledTimes(1);
        await second.stop();
        expect(location.stopLocationUpdatesAsync).toHaveBeenCalledTimes(1);
    });

    it("has nothing to turn off once the phone did it", async () => {
        location.hasStartedLocationUpdatesAsync.mockResolvedValue(false);
        const watch = await watchWith(jest.fn());
        await watch.stop();
        expect(location.stopLocationUpdatesAsync).not.toHaveBeenCalled();
    });

    it("records on screen only when the phone refuses the background", async () => {
        const log = jest.spyOn(console, "log").mockImplementation(() => {});
        location.startLocationUpdatesAsync.mockRejectedValueOnce(
            new Error("not allowed"),
        );
        const onFix = jest.fn();
        const watch = await watchWith(onFix);
        expect(watch.background).toBe(false);
        location.watchPositionAsync.mock.calls[0][1](position(1));
        expect(onFix).toHaveBeenCalledTimes(1);
        await watch.stop();
        expect(log).toHaveBeenCalled();
    });

    describe("adapting the sampling", () => {
        const { OS } = Platform;
        const { currentState } = AppState;
        const calls = () => location.startLocationUpdatesAsync.mock.calls;
        function setPhone(os: string, state: typeof currentState) {
            Object.defineProperty(Platform, "OS", {
                value: os,
                configurable: true,
            });
            AppState.currentState = state;
        }
        afterEach(() => setPhone(OS, currentState));

        it("changes the options of the running task, once", async () => {
            setPhone("android", "active");
            const watch = await watchWith(jest.fn());
            expect(calls()[0][1]).toMatchObject({
                accuracy: Location.Accuracy.Highest,
                timeInterval: SAMPLING.normal.walking.intervalMs,
                deferredUpdatesInterval: BACKGROUND_BATCH_MS,
            });
            await watch.adapt?.(SAMPLING.normal.walking);
            expect(calls()).toHaveLength(1);

            await watch.adapt?.(SAMPLING.saver.still);
            await watch.adapt?.(SAMPLING.saver.still);
            expect(calls()).toHaveLength(2);
            expect(calls()[1][0]).toBe(TRACKING_TASK);
            expect(calls()[1][1]).toMatchObject({
                accuracy: Location.Accuracy.High,
                timeInterval: SAMPLING.saver.still.intervalMs,
                // Left out, Android would end the notification.
                foregroundService: { notificationTitle: "Randonnée en cours" },
            });
            expect(location.stopLocationUpdatesAsync).not.toHaveBeenCalled();
        });

        it("waits for the app to be back on screen on Android", async () => {
            setPhone("android", "active");
            const watch = await watchWith(jest.fn());
            setPhone("android", "background");
            await watch.adapt?.(SAMPLING.normal.still);
            expect(calls()).toHaveLength(1);
            setPhone("android", "active");
            await watch.adapt?.(SAMPLING.normal.still);
            expect(calls()).toHaveLength(2);
        });

        it("adapts with the screen locked on iOS", async () => {
            setPhone("ios", "background");
            const watch = await watchWith(jest.fn());
            await watch.adapt?.(SAMPLING.normal.still);
            expect(calls()).toHaveLength(2);
        });

        it("keeps recording as before when the phone refuses", async () => {
            const log = jest.spyOn(console, "log").mockImplementation(() => {});
            setPhone("ios", "active");
            const onFix = jest.fn();
            const watch = await watchWith(onFix);
            location.startLocationUpdatesAsync.mockRejectedValueOnce(
                new Error("not allowed"),
            );
            await watch.adapt?.(SAMPLING.normal.still);
            await receive(1);
            expect(onFix).toHaveBeenCalled();
            // Tried again with the next fix.
            await watch.adapt?.(SAMPLING.normal.still);
            expect(calls()).toHaveLength(3);
            expect(log).toHaveBeenCalled();
        });

        it("doesn't turn the GPS on again once stopped", async () => {
            setPhone("ios", "active");
            const watch = await watchWith(jest.fn());
            await watch.stop();
            await watch.adapt?.(SAMPLING.normal.still);
            expect(calls()).toHaveLength(1);
        });
    });

    describe("notification permission", () => {
        const { OS, Version } = Platform;
        function setPlatform(os: string, version: number) {
            Object.defineProperty(Platform, "OS", {
                value: os,
                configurable: true,
            });
            Object.defineProperty(Platform, "Version", {
                value: version,
                configurable: true,
            });
        }
        beforeEach(() => {
            location.requestForegroundPermissionsAsync.mockResolvedValue(
                GRANTED,
            );
            location.getForegroundPermissionsAsync.mockResolvedValue(GRANTED);
        });
        afterEach(() => setPlatform(OS, Version as number));

        it("is asked on Android 13 and up, with the location", async () => {
            setPlatform("android", 34);
            const request = jest
                .spyOn(PermissionsAndroid, "request")
                .mockResolvedValue("denied");
            // The recording works without it.
            expect(await backgroundLocation.getAccess(true)).toBe("granted");
            expect(request).toHaveBeenCalledWith(
                "android.permission.POST_NOTIFICATIONS",
            );

            request.mockClear();
            await backgroundLocation.getAccess(false);
            setPlatform("android", 32);
            await backgroundLocation.getAccess(true);
            setPlatform("ios", 26);
            await backgroundLocation.getAccess(true);
            expect(request).not.toHaveBeenCalled();
        });

        it("isn't asked when the location is refused", async () => {
            setPlatform("android", 34);
            const request = jest.spyOn(PermissionsAndroid, "request");
            location.requestForegroundPermissionsAsync.mockResolvedValue({
                ...GRANTED,
                granted: false,
            });
            expect(await backgroundLocation.getAccess(true)).toBe("denied");
            expect(request).not.toHaveBeenCalled();
        });

        it("uses the browser's location on the web", async () => {
            setPlatform("web", 0);
            const watch = await watchWith(jest.fn());
            expect(watch.background).toBe(false);
            expect(location.startLocationUpdatesAsync).not.toHaveBeenCalled();
        });
    });
});
