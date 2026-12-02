import * as Mapbox from "@rnmapbox/maps";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { TrailRouteMap } from "./trail-route-map";

interface MapboxMock {
    mock: {
        props: jest.Mock<void, [string, Record<string, unknown>]>;
        camera: { setCamera: jest.Mock };
    };
}
// The manual mock in __mocks__/ adds `mock` to the package (see there).
const mapbox = Mapbox as unknown as MapboxMock;

function lastProps(name: string) {
    const props = mapbox.mock.props.mock.calls
        .filter(([component]) => component === name)
        .at(-1)?.[1];
    if (!props) throw new Error(`${name} was not rendered`);
    return props as Record<string, unknown> & {
        onDidFinishLoadingMap: () => void;
        onMapIdle: (state: { properties: { zoom: number } }) => void;
    };
}

const ROUTE: [number, number][] = [
    [6.1, 45.8],
    [6.2, 45.9],
];

function resize(width: number, height: number) {
    fireEvent(screen.getByTestId("mapbox-mapview").parent!, "layout", {
        nativeEvent: { layout: { width, height } },
    });
}

describe("TrailRouteMap", () => {
    beforeEach(() => {
        mapbox.mock.props.mockClear();
        mapbox.mock.camera.setCamera.mockClear();
    });

    it("frames the route once loaded, then keeps that view as the widest", () => {
        render(<TrailRouteMap route={ROUTE} />);
        act(() => lastProps("MapView").onDidFinishLoadingMap());
        expect(mapbox.mock.camera.setCamera).toHaveBeenCalledWith(
            expect.objectContaining({
                bounds: { ne: [6.2, 45.9], sw: [6.1, 45.8] },
                animationDuration: 0,
            }),
        );
        expect(lastProps("Camera").minZoomLevel).toBeUndefined();

        act(() => lastProps("MapView").onMapIdle({ properties: { zoom: 11 } }));
        expect(lastProps("Camera").minZoomLevel).toBe(11);
        // Later moves don't change it.
        act(() => lastProps("MapView").onMapIdle({ properties: { zoom: 13 } }));
        expect(lastProps("Camera").minZoomLevel).toBe(11);
    });

    it("frames the route again when its size changes", () => {
        render(<TrailRouteMap route={ROUTE} />);
        resize(300, 200);
        act(() => lastProps("MapView").onDidFinishLoadingMap());
        act(() => lastProps("MapView").onMapIdle({ properties: { zoom: 11 } }));
        mapbox.mock.camera.setCamera.mockClear();

        resize(300, 200);
        expect(mapbox.mock.camera.setCamera).not.toHaveBeenCalled();
        resize(400, 800);
        expect(mapbox.mock.camera.setCamera).toHaveBeenCalledTimes(1);
        // The widest view is read again from the new framing.
        expect(lastProps("Camera").minZoomLevel).toBeUndefined();
    });

    it("keeps the route clear of the system bars", () => {
        render(
            <TrailRouteMap route={ROUTE} safeArea={{ top: 90, bottom: 30 }} />,
        );
        act(() => lastProps("MapView").onDidFinishLoadingMap());
        const { padding } = mapbox.mock.camera.setCamera.mock.calls[0][0];
        const { padding: plain } = (() => {
            mapbox.mock.camera.setCamera.mockClear();
            render(<TrailRouteMap route={ROUTE} />);
            act(() => lastProps("MapView").onDidFinishLoadingMap());
            return mapbox.mock.camera.setCamera.mock.calls[0][0];
        })();
        expect(padding.paddingTop).toBe(plain.paddingTop + 90);
        expect(padding.paddingBottom).toBe(plain.paddingBottom + 30);
    });

    it("is a still view when not interactive", () => {
        render(<TrailRouteMap route={ROUTE} interactive={false} />);
        expect(lastProps("MapView")).toMatchObject({
            scrollEnabled: false,
            zoomEnabled: false,
        });
    });
});
