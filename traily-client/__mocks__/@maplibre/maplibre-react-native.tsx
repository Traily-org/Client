// MapLibre's native views and modules don't exist under Jest (its package
// even ships untranspiled native specs). This manual mock sits next to
// node_modules, so it applies to every test without a `jest.mock` call.
// Each component renders its children in a View and records its props in
// `mock.props`, so a test can read them or call a handler such as `onPress`.
// Add here any MapLibre export the app starts using.
import {
    forwardRef,
    type ReactNode,
    type Ref,
    useImperativeHandle,
} from "react";
import { View } from "react-native";

const map = {
    queryRenderedFeatures: jest.fn(async () => []),
    getViewState: jest.fn(async () => ({ bounds: [0, 0, 0, 0], zoom: 0 })),
};
const camera = { fitBounds: jest.fn(), easeTo: jest.fn() };

export const mock = {
    /** Called with the component's name and props on every render. */
    props: jest.fn<void, [string, Record<string, unknown>]>(),
    /** Methods of the `ref` of `Map` and `Camera`. */
    map,
    camera,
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
            <View testID={`maplibre-${name.toLowerCase()}`}>
                {props.children}
            </View>
        );
    });
    Component.displayName = name;
    return Component;
}

export const Map = mockComponent("Map", map);
export const Camera = mockComponent("Camera", camera);
export const Marker = mockComponent("Marker");
export const GeoJSONSource = mockComponent("GeoJSONSource");
export const Layer = mockComponent("Layer");

export const OfflineManager = {
    setMaximumAmbientCacheSize: jest.fn(async () => undefined),
};
