// Mapbox's native views and modules don't exist under Jest (its package
// even ships untranspiled ES modules). This manual mock sits next to
// node_modules, so it applies to every test without a `jest.mock` call.
// Each component renders its children in a View and records its props in
// `mock.props`, so a test can read them or call a handler such as `onPress`.
// Add here any Mapbox export the app starts using.
import {
    forwardRef,
    type ReactNode,
    type Ref,
    useImperativeHandle,
} from "react";
import { View } from "react-native";

const map = {
    getCoordinateFromView: jest.fn(async (): Promise<number[]> => [0, 0]),
    queryTerrainElevation: jest.fn(async (): Promise<number> => 0),
    queryRenderedFeaturesInRect: jest.fn(async () => ({
        type: "FeatureCollection",
        features: [] as unknown[],
    })),
};
const camera = { setCamera: jest.fn() };

/** An offline pack as the offline manager hands it. */
interface MockPack {
    name: string;
    metadata: Record<string, unknown>;
    status: jest.Mock;
    resume: jest.Mock;
    pause: jest.Mock;
}

const packs = new Map<string, MockPack>();

function mockPack(name: string, metadata: Record<string, unknown>): MockPack {
    return {
        name,
        metadata: { ...metadata, name },
        status: jest.fn(async () => ({ name, state: "complete" })),
        resume: jest.fn(async () => undefined),
        pause: jest.fn(async () => undefined),
    };
}

export const offlineManager = {
    getPack: jest.fn(async (name: string) => packs.get(name)),
    getPacks: jest.fn(async () => [...packs.values()]),
    createPack: jest.fn(
        async (options: {
            name: string;
            metadata?: Record<string, unknown>;
        }) => {
            packs.set(
                options.name,
                mockPack(options.name, options.metadata ?? {}),
            );
        },
    ),
    deletePack: jest.fn(async (name: string) => {
        packs.delete(name);
    }),
    subscribe: jest.fn(async () => undefined),
    unsubscribe: jest.fn(),
};

export const mock = {
    /** Called with the component's name and props on every render. */
    props: jest.fn<void, [string, Record<string, unknown>]>(),
    /** Methods of the `ref` of `MapView` and `Camera`. */
    map,
    camera,
    /** Offline packs on the "device": `addPack` to put one there. */
    packs,
    addPack(name: string, metadata: Record<string, unknown> = {}) {
        const pack = mockPack(name, metadata);
        packs.set(name, pack);
        return pack;
    },
};

interface MockProps {
    children?: ReactNode;
    [prop: string]: unknown;
}

function mockComponent(name: string, handle?: object) {
    const Component = forwardRef(function MockComponent(
        props: MockProps,
        ref: Ref<object>,
    ) {
        mock.props(name, props);
        useImperativeHandle(ref, () => handle ?? {});
        return (
            <View testID={`mapbox-${name.toLowerCase()}`}>
                {props.children}
            </View>
        );
    });
    Component.displayName = name;
    return Component;
}

export const MapView = mockComponent("MapView", map);
export const Camera = mockComponent("Camera", camera);
export const MarkerView = mockComponent("MarkerView");
export const ShapeSource = mockComponent("ShapeSource");
export const LineLayer = mockComponent("LineLayer");
export const CircleLayer = mockComponent("CircleLayer");
export const SymbolLayer = mockComponent("SymbolLayer");
export const RasterDemSource = mockComponent("RasterDemSource");
export const Atmosphere = mockComponent("Atmosphere");
export const Terrain = mockComponent("Terrain");

export const Logger = { setLogCallback: jest.fn() };

const Mapbox = { setAccessToken: jest.fn(async () => null) };
export default Mapbox;
