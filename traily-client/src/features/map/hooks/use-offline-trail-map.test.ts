import * as Mapbox from "@rnmapbox/maps";
import { renderHook, waitFor } from "@testing-library/react-native";
import { NetworkStateType, useNetworkState } from "expo-network";

import { useOfflineMapState } from "./use-offline-map-state";
import { setOfflineMapType } from "./use-offline-map-type";
import { setOfflineNetwork } from "./use-offline-network";
import { useOfflineTrailMap } from "./use-offline-trail-map";
import { getOfflineOffer, requestTrailMap } from "../services/offline-offer";

jest.mock("expo-network", () => ({
    NetworkStateType: { NONE: "NONE", WIFI: "WIFI", CELLULAR: "CELLULAR" },
    useNetworkState: jest.fn(() => ({ isConnected: true, type: "WIFI" })),
}));

interface MapboxMock {
    mock: { packs: Map<string, unknown> };
    offlineManager: { createPack: jest.Mock };
}
// The manual mock in __mocks__/ adds `mock` to the package (see there).
const mapbox = Mapbox as unknown as MapboxMock;

const TRAIL = {
    id: "semnoz",
    name: "Tour du Semnoz",
    route: [
        [6.1, 45.8],
        [6.2, 45.9],
    ] as [number, number][],
};

function useTrailMap(trail: typeof TRAIL | null) {
    useOfflineTrailMap(trail);
    return useOfflineMapState();
}

describe("useOfflineTrailMap", () => {
    beforeEach(() => {
        jest.spyOn(console, "log").mockImplementation(() => {});
        mapbox.mock.packs.clear();
        setOfflineNetwork("wifi");
    });
    afterEach(() => {
        jest.clearAllMocks();
        jest.restoreAllMocks();
    });

    it("offers the picked trail's map once, without downloading it", async () => {
        const hook = renderHook(() => useTrailMap(TRAIL));
        await waitFor(() =>
            expect(hook.result.current).toEqual({ status: "absent" }),
        );
        expect(getOfflineOffer()).toEqual({
            id: "semnoz",
            name: "Tour du Semnoz",
        });
        expect(mapbox.offlineManager.createPack).not.toHaveBeenCalled();
        hook.unmount();
    });

    it("downloads it once asked, in the base map kept", async () => {
        setOfflineMapType("topo");
        requestTrailMap("semnoz");
        const hook = renderHook(() => useTrailMap(TRAIL));
        await waitFor(() =>
            expect(mapbox.offlineManager.createPack).toHaveBeenCalledWith(
                expect.objectContaining({ name: "trail-v4-semnoz-topo" }),
                expect.any(Function),
                expect.any(Function),
            ),
        );
        hook.unmount();
    });

    it("waits for Wi-Fi on mobile data", async () => {
        jest.mocked(useNetworkState).mockReturnValue({
            isConnected: true,
            type: NetworkStateType.CELLULAR,
        });
        setOfflineMapType("topo");
        requestTrailMap("semnoz");
        const hook = renderHook(() => useTrailMap(TRAIL));
        await waitFor(() =>
            expect(hook.result.current).toEqual({
                status: "waiting",
                network: "wifi",
            }),
        );
        hook.unmount();
    });

    it("rests without a trail", () => {
        const hook = renderHook(() => useTrailMap(null));
        expect(hook.result.current).toEqual({ status: "idle" });
    });
});
