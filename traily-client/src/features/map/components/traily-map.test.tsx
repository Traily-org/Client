import * as Mapbox from "@rnmapbox/maps";
import { NetworkStateType, useNetworkState } from "expo-network";
import { Component, type ReactNode } from "react";
import { Text } from "react-native";
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
} from "@testing-library/react-native";

import { setBatterySaverPreference } from "@/hooks/use-battery-saver";

import { setMapMode } from "../hooks/use-map-mode";
import { setMapThreeD } from "../hooks/use-map-three-d";
import { setOfflineMapType } from "../hooks/use-offline-map-type";
import { setOfflineMapState } from "../services/offline-map-state";
import type { MapHike, MapTrail } from "../types";
import { TrailyMap } from "./traily-map";

jest.mock("expo-network", () => ({
    NetworkStateType: { NONE: "NONE", WIFI: "WIFI", CELLULAR: "CELLULAR" },
    useNetworkState: jest.fn(() => ({ isConnected: true, type: "WIFI" })),
}));

interface MapboxMock {
    mock: {
        props: jest.Mock<void, [string, Record<string, unknown>]>;
        map: {
            getCoordinateFromView: jest.Mock;
            queryTerrainElevation: jest.Mock;
            queryRenderedFeaturesInRect: jest.Mock;
        };
        camera: { setCamera: jest.Mock };
    };
    Logger: { setLogCallback: jest.Mock };
}
// The manual mock in __mocks__/ adds `mock` to the package (see there).
const mapbox = Mapbox as unknown as MapboxMock;

// Props of the last render of a mocked Mapbox component.
function lastProps(name: string, match?: (props: never) => boolean) {
    const calls = mapbox.mock.props.mock.calls.filter(
        ([component, props]) =>
            component === name && (!match || match(props as never)),
    );
    const props = calls.at(-1)?.[1];
    if (!props) throw new Error(`${name} was not rendered`);
    return props as Record<string, (...args: never[]) => unknown>;
}

function rendered(name: string): boolean {
    return mapbox.mock.props.mock.calls.some(
        ([component]) => component === name,
    );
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
    upcomingRoute: [[6.15, 45.85], TRAIL.route[1]],
    offTrail: false,
    rejoin: null,
    track: [TRAIL.route[0]],
    paused: false,
    following: true,
    onRail: true,
    orientation: "heading",
};

function renderMap(props: Parameters<typeof TrailyMap>[0] = {}) {
    return render(<TrailyMap {...props} />);
}

describe("TrailyMap", () => {
    // Captured before the tests clear the mocks: set once, on load.
    const logCallback = mapbox.Logger.setLogCallback.mock
        .calls[0]?.[0] as (log: { message: string }) => boolean;

    beforeEach(() => {
        process.env.EXPO_PUBLIC_MAPBOX_TOKEN = "pk.test";
        setMapMode("satellite");
        setMapThreeD(true);
        setBatterySaverPreference("off");
        setOfflineMapState({ status: "idle" });
    });
    afterEach(() => {
        jest.clearAllMocks();
        jest.restoreAllMocks();
    });

    it("draws the chosen base map in 3D, Mapbox's logo above the buttons", () => {
        renderMap({ bottomOffset: 60 });

        const map = lastProps("MapView");
        expect(map.styleURL).toBe(
            "mapbox://styles/mapbox/satellite-streets-v12",
        );
        expect(map.compassEnabled).toBe(false);
        expect(map.scaleBarEnabled).toBe(false);
        expect(rendered("Terrain")).toBe(true);
    });

    it("shows the base map's labels to the horizon, near ones only in a hike", () => {
        const peaks = (props: { id?: string }) =>
            props.id === "natural-point-label";
        const { rerender } = render(<TrailyMap />);
        act(() => lastProps("MapView").onDidFinishLoadingStyle());
        const free = lastProps("SymbolLayer", peaks);
        expect(free.existing).toBe(true);
        expect(JSON.stringify(free.filter)).not.toContain(
            "distance-from-center",
        );

        rerender(<TrailyMap hike={HIKE} />);
        expect(
            JSON.stringify(lastProps("SymbolLayer", peaks).filter),
        ).toContain("distance-from-center");
    });

    it("touches a base map's labels only once its style has loaded", () => {
        // Relief only: missing from the satellite style.
        const contours = (props: { id?: string }) =>
            props.id === "contour-label";
        renderMap();
        expect(rendered("SymbolLayer")).toBe(false);
        act(() => lastProps("MapView").onDidFinishLoadingStyle());
        expect(rendered("SymbolLayer")).toBe(true);

        // The battery saver turns the map to relief: the satellite labels
        // go, and the relief ones wait for its style, or the map crashes.
        mapbox.mock.props.mockClear();
        act(() => setBatterySaverPreference("on"));
        expect(lastProps("MapView").styleURL).toBe(
            "mapbox://styles/mapbox/outdoors-v12",
        );
        expect(rendered("SymbolLayer")).toBe(false);

        act(() => lastProps("MapView").onDidFinishLoadingStyle());
        expect(lastProps("SymbolLayer", contours).existing).toBe(true);
    });

    it("waits for a base map's style shown again before it had loaded", () => {
        renderMap();
        act(() => lastProps("MapView").onDidFinishLoadingStyle());

        // Satellite, relief, then satellite again before relief has loaded:
        // the satellite style reloads.
        act(() => setBatterySaverPreference("on"));
        mapbox.mock.props.mockClear();
        act(() => setBatterySaverPreference("off"));
        expect(lastProps("MapView").styleURL).toBe(
            "mapbox://styles/mapbox/satellite-streets-v12",
        );
        expect(rendered("SymbolLayer")).toBe(false);

        act(() => lastProps("MapView").onDidFinishLoadingStyle());
        expect(rendered("SymbolLayer")).toBe(true);
    });

    it("switches to the relief map picked in the settings", () => {
        renderMap();
        act(() => setMapMode("topo"));
        expect(lastProps("MapView").styleURL).toBe(
            "mapbox://styles/mapbox/outdoors-v12",
        );
    });

    it("stays flat with the 3D switch off", () => {
        setMapThreeD(false);
        renderMap();
        expect(rendered("Terrain")).toBe(false);
    });

    it("draws lighter while saving battery: relief map, flat, fewer frames", () => {
        setBatterySaverPreference("on");
        renderMap();

        const map = lastProps("MapView");
        expect(map.styleURL).toBe("mapbox://styles/mapbox/outdoors-v12");
        expect(map.preferredFramesPerSecond).toBe(30);
        expect(rendered("Terrain")).toBe(false);
    });

    it("shows the offline map's base map without network", () => {
        jest.mocked(useNetworkState).mockReturnValue({
            isConnected: false,
            type: NetworkStateType.NONE,
        });
        setOfflineMapType("topo");
        setOfflineMapState({ status: "ready" });
        renderMap();

        expect(lastProps("MapView").styleURL).toBe(
            "mapbox://styles/mapbox/outdoors-v12",
        );
    });

    it("hands a missing token to the error boundary", () => {
        jest.spyOn(console, "error").mockImplementation(() => {});
        jest.isolateModules(() => {
            delete process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const { TrailyMap: FreshMap } = require("./traily-map");
            render(
                <Boundary>
                    <FreshMap />
                </Boundary>,
            );
        });
        expect(screen.getByText(/EXPO_PUBLIC_MAPBOX_TOKEN/)).toBeTruthy();
    });

    it("frames a touched trail, then reports it, not the map's press", () => {
        const onPressTrail = jest.fn();
        const onPressMap = jest.fn();
        renderMap({ trails: [TRAIL], onPressTrail, onPressMap });

        lastProps(
            "ShapeSource",
            (p: { id: string }) => p.id === "trails",
        ).onPress({
            features: [{ properties: { trailId: "semnoz" } }],
        } as never);
        lastProps("MapView").onPress();

        expect(mapbox.mock.camera.setCamera).toHaveBeenCalledWith(
            expect.objectContaining({
                bounds: { ne: [6.2, 45.9], sw: [6.1, 45.8] },
                animationMode: "easeTo",
            }),
        );
        expect(onPressTrail).toHaveBeenCalledWith("semnoz");
        expect(onPressMap).not.toHaveBeenCalled();
    });

    it("reports a press beside the trails to the map", () => {
        const onPressMap = jest.fn();
        renderMap({ trails: [TRAIL], onPressMap });
        lastProps("MapView").onPress();
        expect(onPressMap).toHaveBeenCalled();
    });

    it("finds a long-pressed trail around the finger", async () => {
        const onPressTrail = jest.fn();
        mapbox.mock.map.queryRenderedFeaturesInRect.mockResolvedValue({
            type: "FeatureCollection",
            features: [
                { properties: {} },
                { properties: { trailId: "semnoz" } },
            ],
        });
        renderMap({ trails: [TRAIL], onPressTrail });

        await act(async () => {
            lastProps("MapView").onLongPress({
                properties: { screenPointX: 100, screenPointY: 200 },
            } as never);
        });

        expect(
            mapbox.mock.map.queryRenderedFeaturesInRect,
        ).toHaveBeenCalledWith(
            [178, 78, 222, 122],
            [],
            ["trails-line", "trails-start"],
        );
        expect(onPressTrail).toHaveBeenCalledWith("semnoz");
    });

    it("ignores a long press beside the trails, or a failed query", async () => {
        const onPressTrail = jest.fn();
        renderMap({ trails: [TRAIL], onPressTrail });
        mapbox.mock.map.queryRenderedFeaturesInRect.mockRejectedValueOnce(
            new Error("detached"),
        );
        await act(async () => {
            lastProps("MapView").onLongPress({
                properties: { screenPointX: 10, screenPointY: 20 },
            } as never);
        });
        expect(onPressTrail).not.toHaveBeenCalled();
    });

    it("ignores a touch on a trail the map doesn't show, or during a hike", () => {
        const onPressTrail = jest.fn();
        const touch = {
            features: [{ properties: { trailId: "semnoz" } }],
        } as never;
        const view = renderMap({ onPressTrail });
        lastProps(
            "ShapeSource",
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
            "ShapeSource",
            (p: { id: string }) => p.id === "trails",
        ).onPress(touch);

        expect(onPressTrail).not.toHaveBeenCalled();
    });

    it("reports the viewport each time the map stands still", () => {
        const onViewportChange = jest.fn();
        renderMap({ onViewportChange });

        lastProps("MapView").onMapIdle({
            properties: {
                bounds: { ne: [7, 46], sw: [6, 45] },
                zoom: 11,
            },
        } as never);

        expect(onViewportChange).toHaveBeenCalledWith({
            bounds: [6, 45, 7, 46],
            zoom: 11,
        });
    });

    it("tells the e2e tests when the map is loaded", () => {
        renderMap();
        expect(screen.getByTestId("map-loading")).toBeTruthy();
        act(() => lastProps("MapView").onDidFinishLoadingMap());
        expect(screen.getByTestId("map-ready")).toBeTruthy();
    });

    it("frames the picked trail once the map is loaded", () => {
        renderMap({ trails: [TRAIL], framedTrail: { trailId: "semnoz" } });
        expect(mapbox.mock.camera.setCamera).not.toHaveBeenCalled();
        act(() => lastProps("MapView").onDidFinishLoadingMap());
        expect(mapbox.mock.camera.setCamera).toHaveBeenCalledWith(
            expect.objectContaining({
                bounds: { ne: [6.2, 45.9], sw: [6.1, 45.8] },
            }),
        );
    });

    it("frames the same trail again for a new request", () => {
        const { rerender } = renderMap({
            trails: [TRAIL],
            framedTrail: { trailId: "semnoz" },
        });
        act(() => lastProps("MapView").onDidFinishLoadingMap());
        mapbox.mock.camera.setCamera.mockClear();

        // e.g. swiped to, moved away, then picked for the hike.
        rerender(
            <TrailyMap trails={[TRAIL]} framedTrail={{ trailId: "semnoz" }} />,
        );
        expect(mapbox.mock.camera.setCamera).toHaveBeenCalledTimes(1);
    });

    it("pins photos and marks the focused trail's end", () => {
        const onPressPin = jest.fn();
        renderMap({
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

        fireEvent.press(screen.getByLabelText("Lac d'Annecy"));
        expect(onPressPin).toHaveBeenCalledWith("lake");
        const coordinates = mapbox.mock.props.mock.calls
            .filter(([name]) => name === "MarkerView")
            .map(([, props]) => props.coordinate);
        expect(coordinates).toEqual(
            expect.arrayContaining([
                [6.12, 45.82],
                [6.2, 45.9],
            ]),
        );
    });

    it("follows the walker, frames the route on pause and lets go when moved by hand", async () => {
        const onStopFollowing = jest.fn();
        const view = renderMap({ onStopFollowing });
        view.rerender(
            <TrailyMap hike={HIKE} onStopFollowing={onStopFollowing} />,
        );

        await waitFor(() =>
            expect(mapbox.mock.camera.setCamera).toHaveBeenCalledWith(
                expect.objectContaining({ centerCoordinate: [6.15, 45.85] }),
            ),
        );
        // The walker's marker and the hike's lines are drawn.
        expect(
            lastProps("ShapeSource", (p: { id: string }) => p.id === "hike")
                .shape,
        ).toMatchObject({ type: "FeatureCollection" });

        act(() => {
            lastProps("MapView").onCameraChanged({
                properties: {
                    center: [6.15, 45.85],
                    zoom: 17,
                    heading: 30,
                    pitch: 60,
                },
                gestures: { isGestureActive: true },
            } as never);
        });
        expect(onStopFollowing).toHaveBeenCalledTimes(1);

        view.rerender(
            <TrailyMap
                hike={{ ...HIKE, paused: true }}
                onStopFollowing={onStopFollowing}
            />,
        );
        expect(mapbox.mock.camera.setCamera).toHaveBeenCalledWith(
            expect.objectContaining({
                bounds: { ne: [6.2, 45.9], sw: [6.1, 45.8] },
                heading: 0,
                pitch: 0,
            }),
        );
    });

    it("turns the map north up, then back to the way ahead, at once", async () => {
        const facing = (heading: number) =>
            expect(mapbox.mock.camera.setCamera).toHaveBeenLastCalledWith(
                expect.objectContaining({ heading }),
            );
        const view = renderMap({ hike: HIKE });
        await waitFor(() =>
            expect(mapbox.mock.camera.setCamera).toHaveBeenCalled(),
        );
        // Towards the route ahead, north-east of the walker.
        const ahead = mapbox.mock.camera.setCamera.mock.lastCall?.[0].heading;
        expect(ahead).toBeGreaterThan(0);

        view.rerender(<TrailyMap hike={{ ...HIKE, orientation: "north" }} />);
        await waitFor(() => facing(0));

        view.rerender(<TrailyMap hike={HIKE} />);
        await waitFor(() => facing(ahead));
    });

    it("turns north up on request, unless a running hike turns the map", () => {
        const view = renderMap({ northRequest: 0 });
        expect(mapbox.mock.camera.setCamera).not.toHaveBeenCalled();
        view.rerender(<TrailyMap northRequest={1} />);
        expect(mapbox.mock.camera.setCamera).toHaveBeenLastCalledWith(
            expect.objectContaining({ heading: 0 }),
        );
        expect(
            mapbox.mock.camera.setCamera.mock.lastCall?.[0],
        ).not.toHaveProperty("centerCoordinate");

        mapbox.mock.camera.setCamera.mockClear();
        view.rerender(<TrailyMap hike={HIKE} northRequest={2} />);
        expect(mapbox.mock.camera.setCamera).not.toHaveBeenCalledWith(
            expect.objectContaining({ heading: 0, animationDuration: 400 }),
        );
    });

    it("writes the map's bearing for a compass", () => {
        const bearing = { set: jest.fn() };
        renderMap({ bearing: bearing as never });
        act(() => {
            lastProps("MapView").onCameraChanged({
                properties: {
                    center: [6, 45],
                    zoom: 12,
                    heading: 75,
                    pitch: 0,
                },
                gestures: { isGestureActive: false },
            } as never);
        });
        expect(bearing.set).toHaveBeenCalledWith(75);
    });

    it("draws the way back to the trail off the route", () => {
        renderMap({
            hike: { ...HIKE, offTrail: true, rejoin: [6.16, 45.86] },
        });
        const shape = lastProps(
            "ShapeSource",
            (p: { id: string }) => p.id === "hike",
        ).shape as unknown as {
            features: { properties: { kind: string } }[];
        };
        expect(shape.features.map((f) => f.properties.kind)).toContain(
            "rejoin",
        );
    });

    it("logs each failing source once, and keeps failed tiles out of the errors", () => {
        const log = jest.spyOn(console, "log").mockImplementation(() => {});
        renderMap();
        const payload = {
            type: "tile",
            sourceId: "traily-dem",
            tileId: "8/1/2",
            error: "offline",
        };
        lastProps("MapView").onMapLoadingError(payload as never);
        lastProps("MapView").onMapLoadingError(payload as never);
        expect(log).toHaveBeenCalledTimes(1);

        expect(logCallback({ message: "Failed to load tile 8/1/2" })).toBe(
            true,
        );
        expect(logCallback({ message: "style changed" })).toBe(false);
        // Shown once only.
        expect(logCallback({ message: "style changed" })).toBe(true);
    });
});
