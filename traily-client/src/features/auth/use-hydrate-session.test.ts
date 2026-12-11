import { addNetworkStateListener, type NetworkState } from "expo-network";
import * as SplashScreen from "expo-splash-screen";
import { AppState, type AppStateStatus } from "react-native";
import { act, renderHook } from "@testing-library/react-native";

import { session } from "./instance";
import { useHydrateSession } from "./use-hydrate-session";

jest.mock("expo-network", () => ({ addNetworkStateListener: jest.fn() }));
jest.mock("expo-splash-screen", () => ({ hide: jest.fn() }));
jest.mock("./instance", () => ({
    session: { hydrate: jest.fn(), revalidate: jest.fn() },
}));

const hydrate = session.hydrate as jest.Mock;
const revalidate = session.revalidate as jest.Mock;

describe("useHydrateSession", () => {
    let onNetwork: (state: NetworkState) => void;
    let onAppState: (status: AppStateStatus) => void;
    const removeNetwork = jest.fn();
    const removeAppState = jest.fn();

    beforeEach(() => {
        jest.clearAllMocks();
        hydrate.mockResolvedValue(undefined);
        (addNetworkStateListener as jest.Mock).mockImplementation(
            (listener) => {
                onNetwork = listener;
                return { remove: removeNetwork };
            },
        );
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

    it("restores the session, then hides the splash", async () => {
        renderHook(() => useHydrateSession());
        expect(hydrate).toHaveBeenCalledTimes(1);

        await act(async () => {});

        expect(SplashScreen.hide).toHaveBeenCalled();
    });

    it("checks the session again when the internet comes back", () => {
        renderHook(() => useHydrateSession());

        onNetwork({ isConnected: true, isInternetReachable: false });
        expect(revalidate).not.toHaveBeenCalled();

        onNetwork({ isConnected: true, isInternetReachable: true });
        expect(revalidate).toHaveBeenCalledTimes(1);

        // Reachability unknown yet: connected is enough.
        onNetwork({ isConnected: true });
        expect(revalidate).toHaveBeenCalledTimes(2);

        onNetwork({ isConnected: false });
        expect(revalidate).toHaveBeenCalledTimes(2);
    });

    it("checks the session again when the app comes back to the foreground", () => {
        renderHook(() => useHydrateSession());

        onAppState("background");
        expect(revalidate).not.toHaveBeenCalled();

        onAppState("active");
        expect(revalidate).toHaveBeenCalledTimes(1);
    });

    it("stops listening once unmounted", () => {
        const { unmount } = renderHook(() => useHydrateSession());

        unmount();

        expect(removeNetwork).toHaveBeenCalled();
        expect(removeAppState).toHaveBeenCalled();
    });
});
