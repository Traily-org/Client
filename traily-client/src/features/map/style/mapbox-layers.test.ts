import { describe, expect, it } from "vitest";

import { getHikeLayers, getTrailLayers } from "./map-styles";
import { toMapboxLayer } from "./mapbox-layers";

describe("toMapboxLayer", () => {
    it("merges paint and layout into one camel-cased style", () => {
        const layer = toMapboxLayer(getTrailLayers("topo")[0]);
        expect(layer.id).toBe("trails-casing");
        expect(layer.type).toBe("line");
        expect(layer.sourceID).toBe("trails");
        expect(layer.minZoomLevel).toBe(10);
        expect(layer.style).toMatchObject({
            lineColor: "#ffffff",
            lineJoin: "round",
            lineCap: "round",
        });
        expect(Object.keys(layer.style)).not.toContain("line-color");
    });

    it("keeps the expressions and the filter as they are", () => {
        const spec = getTrailLayers("satellite")[2];
        const layer = toMapboxLayer(spec);
        expect(layer.type).toBe("circle");
        expect(layer.filter).toEqual(spec.filter);
        expect(layer.style).toMatchObject({
            circleStrokeOpacity: spec.paint["circle-stroke-opacity"],
            circleColor: spec.paint["circle-color"],
        });
    });

    it("converts every hike layer", () => {
        const layers = getHikeLayers().map(toMapboxLayer);
        expect(layers.map((layer) => layer.id)).toEqual([
            "hike-walked",
            "hike-rejoin",
            "hike-track-casing",
            "hike-track",
        ]);
        expect(layers.every((layer) => layer.sourceID === "hike")).toBe(true);
        // Dots back to the route, in Mapbox's camelCase.
        expect(layers[1].style).toMatchObject({ lineDasharray: [0, 2] });
    });
});
