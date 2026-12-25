import { act, renderHook } from "@testing-library/react-native";
import { BackHandler } from "react-native";

import {
    discardHike,
    endHike,
    selectHikeTrail,
    startHike,
} from "../services/hike-session";
import { useHikeSummary, useOpenHikeSummary } from "./use-hike-summary";

const mockRouter = { push: jest.fn(), dismissTo: jest.fn() };
jest.mock("expo-router", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    return { useRouter: () => mockRouter, useFocusEffect: useEffect };
});

const TRAIL = {
    id: "semnoz",
    name: "Tour du Semnoz",
    distanceKm: 2,
    elevationGainM: 620,
};

describe("opening the hike summary", () => {
    beforeEach(() => {
        discardHike();
        mockRouter.push.mockClear();
    });

    it("waits for the end of the hike", () => {
        renderHook(() => useOpenHikeSummary());
        act(() => {
            selectHikeTrail(TRAIL);
            startHike();
        });
        expect(mockRouter.push).not.toHaveBeenCalled();
        act(() => endHike());
        expect(mockRouter.push).toHaveBeenCalledTimes(1);
        expect(mockRouter.push).toHaveBeenCalledWith("/hike-summary");
        act(() => discardHike());
        expect(mockRouter.push).toHaveBeenCalledTimes(1);
    });

    it("holds the Android back button", () => {
        const listen = jest.spyOn(BackHandler, "addEventListener");
        selectHikeTrail(TRAIL);
        startHike();
        endHike();
        renderHook(() => useHikeSummary());
        expect(listen.mock.calls[0][1]({} as never)).toBe(true);
    });
});
