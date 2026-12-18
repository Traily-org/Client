import { act, renderHook } from "@testing-library/react-native";
import {
    type NetworkState,
    NetworkStateType,
    useNetworkState,
} from "expo-network";

import { OFFLINE_DELAY_MS, useIsOffline } from "./use-is-offline";

jest.mock("expo-network", () => ({
    ...jest.requireActual("expo-network/build/Network.types"),
    useNetworkState: jest.fn(),
}));

const ONLINE: NetworkState = {
    isConnected: true,
    isInternetReachable: true,
    type: NetworkStateType.WIFI,
};

describe("useIsOffline", () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    function render(state: NetworkState) {
        jest.mocked(useNetworkState).mockReturnValue(state);
        const { result, rerender } = renderHook(() => useIsOffline());
        return {
            result,
            change(next: NetworkState) {
                jest.mocked(useNetworkState).mockReturnValue(next);
                rerender({});
            },
        };
    }

    const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));

    it("says nothing before the network is known", () => {
        const { result } = render({});
        wait(OFFLINE_DELAY_MS);
        expect(result.current).toBe(false);
    });

    it.each<[string, NetworkState]>([
        ["without connection", { isConnected: false }],
        ["without network", { type: NetworkStateType.NONE }],
        ["without internet access", { ...ONLINE, isInternetReachable: false }],
    ])("is offline %s, after a moment", (_name, state) => {
        const { result } = render(state);
        wait(OFFLINE_DELAY_MS - 1);
        expect(result.current).toBe(false);
        wait(1);
        expect(result.current).toBe(true);
    });

    it("ignores a short cut", () => {
        const { result, change } = render(ONLINE);
        change({ isConnected: false });
        wait(1_000);
        change(ONLINE);
        wait(OFFLINE_DELAY_MS);
        expect(result.current).toBe(false);
    });

    it("is online as soon as the network is back, and waits again after", () => {
        const { result, change } = render({ isConnected: false });
        wait(OFFLINE_DELAY_MS);
        change(ONLINE);
        expect(result.current).toBe(false);
        change({ isConnected: false });
        expect(result.current).toBe(false);
    });
});
