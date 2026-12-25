import { act, renderHook } from "@testing-library/react-native";

import {
    clearHikeTrail,
    discardHike,
    getHikeSession,
    pauseHike,
    recordFix,
    selectHikeTrail,
    startHike,
} from "../services/hike-session";
import type { LngLat } from "../types";
import { useHikeProgress, useHikeSession } from "./use-hike-session";

const TRAIL = {
    id: "semnoz",
    name: "Tour du Semnoz",
    distanceKm: 2,
    elevationGainM: 620,
};
// About 222 m due north, in two steps of 111 m.
const ROUTE: LngLat[] = [
    [6.1, 45.8],
    [6.1, 45.801],
    [6.1, 45.802],
];
const MINUTE = 60_000;

describe("useHikeSession", () => {
    beforeEach(() => discardHike());

    it("re-renders when the shared session changes and unsubscribes on unmount", () => {
        const { result, unmount } = renderHook(() => useHikeSession());
        act(() => selectHikeTrail(TRAIL));
        expect(result.current.trail).toEqual(TRAIL);

        act(() => clearHikeTrail());
        expect(result.current.trail).toBeNull();

        unmount();
        selectHikeTrail(TRAIL);
        startHike(0);
        expect(getHikeSession().status).toBe("running");
    });
});

describe("useHikeProgress", () => {
    beforeEach(() => {
        discardHike();
        jest.useFakeTimers({ now: 0 });
        selectHikeTrail(TRAIL);
    });
    afterEach(() => jest.useRealTimers());

    it("counts the time walked every second while running", () => {
        startHike(0);
        const { result } = renderHook(() => useHikeProgress(getHikeSession()));
        act(() => jest.advanceTimersByTime(1000));
        expect(result.current.elapsedMs).toBe(1000);
        act(() => jest.advanceTimersByTime(15 * MINUTE - 1000));
        expect(result.current.elapsedMs).toBe(15 * MINUTE);
    });

    it("stops counting while paused", () => {
        startHike(0);
        pauseHike(10 * MINUTE);
        const { result } = renderHook(() => useHikeProgress(getHikeSession()));
        act(() => jest.advanceTimersByTime(15 * MINUTE));
        expect(result.current.elapsedMs).toBe(10 * MINUTE);
    });

    it("measures the distance and progress from the GPS fixes", () => {
        startHike(0);
        ROUTE.forEach((lngLat, index) =>
            recordFix(
                { lngLat, accuracyM: 5, timestamp: (index + 1) * MINUTE },
                ROUTE,
            ),
        );
        const { result } = renderHook(() => useHikeProgress(getHikeSession()));
        expect(result.current.distanceKm).toBeCloseTo(0.222, 2);
        expect(result.current.progressShare).toBeCloseTo(1, 1);
    });

    it("records no fix while paused", () => {
        startHike(0);
        pauseHike(MINUTE);
        recordFix({ lngLat: ROUTE[0], accuracyM: 5, timestamp: MINUTE }, ROUTE);
        expect(getHikeSession().tracking.track).toEqual([]);
    });
});
