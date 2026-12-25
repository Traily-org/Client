import { act, renderHook } from "@testing-library/react-native";
import * as Location from "expo-location";
import { AppState, type AppStateStatus } from "react-native";

import { hikeLocation } from "../services/hike-location";
import {
    discardHike,
    getHikeSession,
    pauseHike,
    resumeHike,
    selectHikeTrail,
    startHike,
} from "../services/hike-session";
import { setSimulationScenario } from "../services/simulation-settings";
import type { LngLat } from "../types";
import { useHikeLocation, useLiveSpeed } from "./use-hike-location";
import { useHikeSession } from "./use-hike-session";

const mocked = jest.mocked(Location);
const TRAIL = {
    id: "semnoz",
    name: "Tour du Semnoz",
    distanceKm: 2,
    elevationGainM: 620,
};
const ROUTE: LngLat[] = [
    [6.1, 45.8],
    [6.1, 45.81],
];
const GRANTED = {
    granted: true,
    canAskAgain: true,
    expires: "never",
    status: "granted",
} as Location.LocationPermissionResponse;

const flush = () => act(async () => {});

describe("useHikeLocation", () => {
    const remove = jest.fn();
    let onAppState: (state: AppStateStatus) => void;

    beforeEach(() => {
        jest.clearAllMocks();
        jest.spyOn(AppState, "addEventListener").mockImplementation(
            (_type, listener) => {
                onAppState = listener;
                return { remove: jest.fn() } as never;
            },
        );
        mocked.requestForegroundPermissionsAsync.mockResolvedValue(GRANTED);
        mocked.getForegroundPermissionsAsync.mockResolvedValue(GRANTED);
        mocked.watchPositionAsync.mockResolvedValue({ remove });
        setSimulationScenario("off");
        discardHike();
        selectHikeTrail(TRAIL);
    });
    afterEach(() => {
        act(() => discardHike());
        jest.restoreAllMocks();
    });

    function renderLocation(route: LngLat[] | undefined = ROUTE) {
        return renderHook(() => {
            const session = useHikeSession();
            useHikeLocation(session.status, route);
            return useLiveSpeed(session);
        });
    }

    function sendFix(speed: number) {
        const calls = mocked.watchPositionAsync.mock.calls;
        const [, onLocation] = calls[calls.length - 1];
        act(() => {
            onLocation({
                coords: {
                    latitude: 45.8,
                    longitude: 6.1,
                    altitude: 900,
                    accuracy: 5,
                    altitudeAccuracy: 3,
                    heading: 0,
                    speed,
                },
                timestamp: Date.now(),
            });
        });
    }

    it("records the phone's positions only while the hike runs", async () => {
        const { result } = renderLocation();
        await flush();
        expect(mocked.requestForegroundPermissionsAsync).not.toHaveBeenCalled();

        act(() => startHike());
        await flush();
        sendFix(1.5);
        expect(getHikeSession().tracking.track).toEqual([[6.1, 45.8]]);
        expect(result.current).toBe(1.5);

        act(() => pauseHike());
        expect(remove).toHaveBeenCalledTimes(1);
        expect(result.current).toBeNull();

        act(() => resumeHike());
        await flush();
        expect(mocked.watchPositionAsync).toHaveBeenCalledTimes(2);

        act(() => discardHike());
        expect(remove).toHaveBeenCalledTimes(2);
        expect(hikeLocation.getStatus()).toBe("off");
    });

    it("stops the GPS when the map goes away", async () => {
        const { unmount } = renderLocation();
        act(() => startHike());
        await flush();
        unmount();
        expect(remove).toHaveBeenCalled();
    });

    it("tries again on the way back from the phone's settings", async () => {
        mocked.requestForegroundPermissionsAsync.mockResolvedValue({
            ...GRANTED,
            granted: false,
            canAskAgain: false,
        });
        renderLocation();
        act(() => startHike());
        await flush();
        expect(hikeLocation.getStatus()).toBe("blocked");

        act(() => onAppState("background"));
        await flush();
        expect(hikeLocation.getStatus()).toBe("blocked");
        act(() => onAppState("active"));
        await flush();
        expect(hikeLocation.getStatus()).toBe("searching");
    });

    it("leaves the GPS off while a walk is simulated", async () => {
        setSimulationScenario("follow");
        const { result } = renderLocation();
        act(() => startHike());
        await flush();
        expect(mocked.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
        expect(getHikeSession().tracking.track).toHaveLength(1);
        // Dated as real fixes are, for the summary.
        expect(getHikeSession().tracking.trackTimes[0]).toBeGreaterThan(1e12);
        expect(result.current).toBeCloseTo(4 / 3.6);
    });
});
