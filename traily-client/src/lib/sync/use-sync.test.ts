import { act, renderHook } from "@testing-library/react-native";
import { addNetworkStateListener, type NetworkState } from "expo-network";
import { AppState, type AppStateStatus } from "react-native";

import { setAnonymous, setAuthenticated } from "@/store/session";

import { syncEngine, useSyncStatus, useSyncTriggers } from "./index";

jest.mock("expo-network", () => ({ addNetworkStateListener: jest.fn() }));

describe("useSyncTriggers", () => {
    let onNetwork: (state: NetworkState) => void;
    let onAppState: (state: AppStateStatus) => void;
    const removeNetwork = jest.fn();
    const removeAppState = jest.fn();
    let wake: jest.SpyInstance;

    beforeEach(() => {
        jest.clearAllMocks();
        wake = jest.spyOn(syncEngine, "wake").mockResolvedValue();
        jest.mocked(addNetworkStateListener).mockImplementation((listener) => {
            onNetwork = listener;
            return { remove: removeNetwork };
        });
        jest.spyOn(AppState, "addEventListener").mockImplementation(
            (_type, listener) => {
                onAppState = listener;
                return { remove: removeAppState };
            },
        );
    });
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it("wakes the queue at launch, when the network is back and in front", () => {
        renderHook(() => useSyncTriggers("user-a"));
        expect(wake).toHaveBeenCalledTimes(1);

        onNetwork({ isConnected: false, isInternetReachable: false });
        onNetwork({ isConnected: true, isInternetReachable: false });
        expect(wake).toHaveBeenCalledTimes(1);
        onNetwork({ isConnected: true, isInternetReachable: true });
        expect(wake).toHaveBeenCalledTimes(2);

        onAppState("background");
        expect(wake).toHaveBeenCalledTimes(2);
        onAppState("active");
        expect(wake).toHaveBeenCalledTimes(3);
    });

    it("wakes it again for another account, and stops once unmounted", () => {
        const { rerender, unmount } = renderHook(
            (id: string) => useSyncTriggers(id),
            { initialProps: "user-a" },
        );
        rerender("user-b");
        expect(wake).toHaveBeenCalledTimes(2);

        unmount();
        expect(removeNetwork).toHaveBeenCalledTimes(2);
        expect(removeAppState).toHaveBeenCalledTimes(2);
    });
});

describe("useSyncStatus", () => {
    afterEach(() => setAnonymous());

    it("follows the queue of the signed-in user", async () => {
        // No database in the tests: the shared queue falls back to memory.
        jest.spyOn(console, "log").mockImplementation(() => {});
        setAuthenticated({ id: "user-a" } as Parameters<
            typeof setAuthenticated
        >[0]);
        const { result } = renderHook(() => useSyncStatus());
        expect(result.current).toEqual({ pending: 0, failed: 0 });

        await act(async () => {
            await syncEngine.enqueue({ id: "a", kind: "none", payload: null });
            await syncEngine.wake();
        });
        expect(result.current).toEqual({ pending: 1, failed: 0 });
    });
});
