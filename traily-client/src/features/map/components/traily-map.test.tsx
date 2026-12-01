import * as MapLibre from "@maplibre/maplibre-react-native";
import type { ReactNode } from "react";
import { Component } from "react";
import { Linking, Text } from "react-native";
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
} from "@testing-library/react-native";

import { getMapStyle } from "../style/map-styles";
import { setMapMode } from "../hooks/use-map-mode";
import type { MapHike, MapTrail } from "../types";
import { TrailyMap } from "./traily-map";

jest.mock("../style/map-styles", () => ({
    ...jest.requireActual("../style/map-styles"),
    getMapStyle: jest.fn(),
}));

interface MapLibreMock {
    mock: {
        props: jest.Mock<void, [string, Record<string, unknown>]>;
        map: {
            queryRenderedFeatures: jest.Mock;
            getViewState: jest.Mock;
        };
        camera: { fitBounds: jest.Mock; easeTo: jest.Mock };
    };
    OfflineManager: { setMaximumAmbientCacheSize: jest.Mock };
}
// The manual mock in __mocks__/ adds `mock` to the package (see there).
const maplibre = MapLibre as unknown as MapLibreMock;

// Props of the last render of a mocked MapLibre component.
function lastProps(name: string, match?: (props: never) => boolean) {
    const calls = maplibre.mock.props.mock.calls.filter(
        ([component, props]) =>
            component === name && (!match || match(props as never)),
    );
    const props = calls.at(-1)?.[1];
    if (!props) throw new Error(`${name} was not rendered`);
    return props as Record<string, (...args: never[]) => unknown>;
}

class Boundary extends Component<
    { children: ReactNode },
    { error: Error | null }
> {
    state = { error: null as Error | null };
    static getDerivedStateFromError(error: Error) {
        return { error };
    }
    render() {
        return this.state.error ? (
            <Text>{this.state.error.message}</Text>
        ) : (
            this.props.children
        );
    }
}

const STYLE = { version: 8, sources: {}, layers: [] };
const TRAIL: MapTrail = {
    id: "semnoz",
    name: "Tour du Semnoz",
    route: [
        [6.1, 45.8],
        [6.2, 45.9],
    ],
};
const HIKE: MapHike = {
    route: TRAIL.route,
    position: { lngLat: [6.15, 45.85], heading: 30 },
    walkedRoute: [TRAIL.route[0]],
    track: [TRAIL.route[0]],
    paused: false,
    following: true,
};

async function renderMap(props: Parameters<typeof TrailyMap>[0] = {}) {
    const view = render(<TrailyMap {...props} />);
    await screen.findByTestId("maplibre-map");
    return view;
}

describe("TrailyMap", () => {
    beforeEach(() => {
        setMapMode("trail");
        jest.mocked(getMapStyle).mockResolvedValue(STYLE);
    });
    afterEach(() => {
        jest.clearAllMocks();
        jest.restoreAllMocks();
    });

    // Must stay first: TrailyMap sets the cache size once per module load.
    it("renders the loaded style and raises the ambient cache ceiling once", async () => {
        const first = await renderMap();
        first.unmount();
        await renderMap();

        expect(getMapStyle).toHaveBeenCalledWith("trail");
        expect(lastProps("Map").mapStyle).toBe(STYLE);
        const { setMaximumAmbientCacheSize } = maplibre.OfflineManager;
        expect(setMaximumAmbientCacheSize).toHaveBeenCalledTimes(1);
        expect(setMaximumAmbientCacheSize).toHaveBeenCalledWith(
            200 * 1024 * 1024,
        );
    });

    it("loads the style of the mode picked in the settings", async () => {
        await renderMap();
        act(() => setMapMode("topo"));
        await waitFor(() => expect(getMapStyle).toHaveBeenCalledWith("topo"));
    });

    it("hands a style error to the error boundary before any style has loaded", async () => {
        jest.spyOn(console, "error").mockImplementation(() => {});
        jest.mocked(getMapStyle).mockRejectedValue(
            new Error("EXPO_PUBLIC_MAPTILER_KEY is not set"),
        );
        render(
            <Boundary>
                <TrailyMap />
            </Boundary>,
        );
        expect(
            await screen.findByText(/EXPO_PUBLIC_MAPTILER_KEY/),
        ).toBeTruthy();
        expect(screen.queryByTestId("maplibre-map")).toBeNull();
    });

    it("opens MapTiler's site from the legal logo", async () => {
        const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
        await renderMap();
        fireEvent.press(screen.getByLabelText("MapTiler logo"));
        expect(openURL).toHaveBeenCalledWith("https://www.maptiler.com");
    });

    it("frames a touched trail, then reports it", async () => {
        const onPressTrail = jest.fn();
        const onPressMap = jest.fn();
        await renderMap({ trails: [TRAIL], onPressTrail, onPressMap });
        const stopPropagation = jest.fn();

        lastProps(
            "GeoJSONSource",
            (p: { id: string }) => p.id === "trails",
        ).onPress({
            nativeEvent: { features: [{ properties: { trailId: "semnoz" } }] },
            stopPropagation,
        } as never);

        expect(maplibre.mock.camera.fitBounds).toHaveBeenCalledWith(
            [6.1, 45.8, 6.2, 45.9],
            expect.objectContaining({ duration: 700 }),
        );
        expect(onPressTrail).toHaveBeenCalledWith("semnoz");
        expect(stopPropagation).toHaveBeenCalled();
        expect(onPressMap).not.toHaveBeenCalled();
    });

    it("finds a long-pressed trail around the finger", async () => {
        const onPressTrail = jest.fn();
        maplibre.mock.map.queryRenderedFeatures.mockResolvedValue([
            { properties: {} },
            { properties: { trailId: "semnoz" } },
        ]);
        await renderMap({ trails: [TRAIL], onPressTrail });

        await act(async () => {
            lastProps("Map").onLongPress({
                nativeEvent: { point: [100, 200] },
            } as never);
        });

        expect(maplibre.mock.map.queryRenderedFeatures).toHaveBeenCalledWith(
            [
                [78, 178],
                [122, 222],
            ],
            { layers: ["trails-line", "trails-start"] },
        );
        expect(onPressTrail).toHaveBeenCalledWith("semnoz");
    });

    it("ignores a touch on a trail the map doesn't show, or during a hike", async () => {
        const onPressTrail = jest.fn();
        const touch = {
            nativeEvent: { features: [{ properties: { trailId: "semnoz" } }] },
            stopPropagation: jest.fn(),
        } as never;
        const view = await renderMap({ onPressTrail });
        lastProps(
            "GeoJSONSource",
            (p: { id: string }) => p.id === "trails",
        ).onPress(touch);
        view.rerender(
            <TrailyMap
                trails={[TRAIL]}
                onPressTrail={onPressTrail}
                hike={HIKE}
            />,
        );
        lastProps(
            "GeoJSONSource",
            (p: { id: string }) => p.id === "trails",
        ).onPress(touch);

        expect(onPressTrail).not.toHaveBeenCalled();
    });

    it("reports the viewport once loaded and after each move", async () => {
        const onViewportChange = jest.fn();
        maplibre.mock.map.getViewState.mockResolvedValue({
            bounds: [6, 45, 7, 46],
            zoom: 11,
        });
        await renderMap({ onViewportChange });

        await act(async () => lastProps("Map").onDidFinishLoadingMap());
        lastProps("Map").onRegionDidChange({
            nativeEvent: {
                bounds: [6.1, 45.1, 6.9, 45.9],
                zoom: 12,
                bearing: 0,
                userInteraction: true,
            },
        } as never);

        expect(onViewportChange.mock.calls).toEqual([
            [{ bounds: [6, 45, 7, 46], zoom: 11 }],
            [{ bounds: [6.1, 45.1, 6.9, 45.9], zoom: 12 }],
        ]);
    });

    it("pins photos and marks the focused trail's end", async () => {
        const onPressPin = jest.fn();
        await renderMap({
            trails: [TRAIL],
            focusedTrailId: "semnoz",
            pins: [
                {
                    id: "lake",
                    lngLat: [6.12, 45.82],
                    photoUrl: "https://example.com/lake.jpg",
                    label: "Lac d'Annecy",
                },
            ],
            onPressPin,
        });

        lastProps(
            "Marker",
            (p: { anchor: string }) => p.anchor === "bottom",
        ).onPress();
        expect(onPressPin).toHaveBeenCalledWith("lake");
        expect(
            lastProps(
                "Marker",
                (p: { anchor: string }) => p.anchor === "center",
            ).lngLat,
        ).toEqual([6.2, 45.9]);
    });

    it("follows the walker, frames the route on pause and lets go when moved by hand", async () => {
        const onStopFollowing = jest.fn();
        const view = await renderMap({ onStopFollowing });
        view.rerender(
            <TrailyMap hike={HIKE} onStopFollowing={onStopFollowing} />,
        );

        expect(maplibre.mock.camera.easeTo).toHaveBeenCalledWith(
            expect.objectContaining({
                center: [6.15, 45.85],
                bearing: 30,
                easing: "ease",
            }),
        );

        lastProps("Map").onRegionWillChange({
            nativeEvent: { userInteraction: true },
        } as never);
        expect(onStopFollowing).toHaveBeenCalledTimes(1);

        view.rerender(
            <TrailyMap
                hike={{ ...HIKE, paused: true }}
                onStopFollowing={onStopFollowing}
            />,
        );
        expect(maplibre.mock.camera.fitBounds).toHaveBeenCalledWith(
            [6.1, 45.8, 6.2, 45.9],
            expect.objectContaining({ bearing: 0, pitch: 0 }),
        );
    });
});
