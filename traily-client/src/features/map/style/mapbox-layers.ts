import type {
    CircleLayerStyle,
    LineLayer,
    LineLayerStyle,
} from "@rnmapbox/maps";
import type { ComponentProps } from "react";

import type { TrailLayer } from "./map-styles";

/** `line-color` → `lineColor`: Mapbox's style props are camel-cased. */
function camelCase(property: string): string {
    return property.replace(/-([a-z])/g, (_, letter: string) =>
        letter.toUpperCase(),
    );
}

/** Filter of a Mapbox layer (the package doesn't export its type). */
type FilterExpression = NonNullable<ComponentProps<typeof LineLayer>["filter"]>;

/** A layer of the shared spec format, as Mapbox's layer components take it. */
export interface MapboxLayer {
    id: string;
    type: TrailLayer["type"];
    /**
     * Source the layer draws: given to the layer component itself, as
     * `ShapeSource` only hands its id to its direct children.
     */
    sourceID: string;
    minZoomLevel: number;
    filter: FilterExpression;
    style: LineLayerStyle | CircleLayerStyle;
}

/**
 * Converts a layer of the style spec format (shared with the web's
 * `maplibre-gl`) to Mapbox's: its paint and layout properties merged into
 * one camel-cased style, the expressions kept as they are.
 */
export function toMapboxLayer(layer: TrailLayer): MapboxLayer {
    const style: Record<string, unknown> = {};
    for (const [property, value] of Object.entries({
        ...layer.layout,
        ...layer.paint,
    })) {
        style[camelCase(property)] = value;
    }
    return {
        id: layer.id,
        type: layer.type,
        sourceID: layer.source,
        minZoomLevel: layer.minzoom,
        filter: layer.filter as unknown as FilterExpression,
        style: style as LineLayerStyle | CircleLayerStyle,
    };
}
