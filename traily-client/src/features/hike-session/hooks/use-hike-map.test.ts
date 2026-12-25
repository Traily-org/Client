import { act, renderHook } from "@testing-library/react-native";

import {
    discardHike,
    selectHikeTrail,
    startHike,
} from "../services/hike-session";
import type { LngLat } from "../types";
import { useHikeMap } from "./use-hike-map";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("expo-network", () => ({
    NetworkStateType: { NONE: "NONE", WIFI: "WIFI", CELLULAR: "CELLULAR" },
    useNetworkState: jest.fn(() => ({ isConnected: true, type: "WIFI" })),
}));

const TRAIL = {
    id: "semnoz",
    name: "Tour du Semnoz",
    distanceKm: 2,
    elevationGainM: 620,
};
const ROUTE: LngLat[] = [
    [6.1, 45.8],
    [6.11, 45.81],
];

function renderRunningHike() {
    act(() => {
        selectHikeTrail(TRAIL);
        startHike();
    });
    return renderHook(() => useHikeMap(ROUTE));
}

describe("useHikeMap compass", () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });
    afterEach(() => {
        act(() => discardHike());
        jest.useRealTimers();
    });

    it("turns the map north up outside a running hike", () => {
        const { result } = renderHook(() => useHikeMap(undefined));
        expect(result.current.compassOrientation).toBeNull();
        expect(result.current.northRequest).toBe(0);

        act(() => result.current.pressCompass());
        expect(result.current.northRequest).toBe(1);
    });

    it("turns a running hike's map north up and back while following", () => {
        const { result } = renderRunningHike();
        expect(result.current.compassOrientation).toBe("heading");

        act(() => result.current.pressCompass());
        expect(result.current.compassOrientation).toBe("north");
        expect(result.current.hike?.orientation).toBe("north");
        act(() => result.current.pressCompass());
        expect(result.current.compassOrientation).toBe("heading");
        expect(result.current.northRequest).toBe(0);
    });

    it("follows again in the last orientation once moved by hand", () => {
        const { result } = renderRunningHike();
        act(() => result.current.pressCompass());
        act(() => result.current.stopFollowing());
        expect(result.current.following).toBe(false);

        act(() => result.current.pressCompass());
        expect(result.current.following).toBe(true);
        expect(result.current.compassOrientation).toBe("north");
    });

    it("starts each hike towards the way ahead", () => {
        const { result } = renderRunningHike();
        act(() => result.current.pressCompass());
        expect(result.current.compassOrientation).toBe("north");

        // The hike ends north up; the next one starts.
        act(() => discardHike());
        act(() => {
            selectHikeTrail(TRAIL);
            startHike();
        });
        expect(result.current.compassOrientation).toBe("heading");
    });
});
