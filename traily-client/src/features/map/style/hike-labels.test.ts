import { getLabelLayerFilters, HIKE_LABEL_MAX_DISTANCE } from "./hike-labels";
import labelLayers from "./mapbox-label-layers.json";
import { getMapboxStyleURL } from "./mapbox-style";

const NEAR = ["<=", ["distance-from-center"], HIKE_LABEL_MAX_DISTANCE];

describe("hike labels", () => {
    // The layers come from the styles the map shows: regenerate them with
    // scripts/mapbox-label-layers.mjs after changing a style.
    it("matches the base maps' Mapbox styles", () => {
        for (const mode of ["topo", "satellite"] as const) {
            expect(getMapboxStyleURL(mode)).toBe(
                `mapbox://styles/mapbox/${labelLayers.styles[mode]}`,
            );
        }
    });

    it("keeps only the labels near the walker during a hike", () => {
        const hiking = getLabelLayerFilters("topo", true);
        const free = getLabelLayerFilters("topo", false);
        expect(hiking.length).toBeGreaterThan(10);
        expect(hiking.map((layer) => layer.id)).toContain(
            "natural-point-label",
        );
        hiking.forEach((layer, index) => {
            expect(layer.id).toBe(free[index].id);
            expect(layer.filter).toEqual(["all", free[index].filter, NEAR]);
        });
    });

    it("sets each layer's own filter back after the hike", () => {
        const peaks = getLabelLayerFilters("satellite", false).find(
            (layer) => layer.id === "natural-point-label",
        );
        const own = labelLayers.layers.satellite.find(
            (layer) => layer.id === "natural-point-label",
        )?.filter;
        expect(peaks?.filter).toEqual(own);
    });

    it("gives a layer without a filter one that keeps everything", () => {
        const layer = getLabelLayerFilters("topo", false).find(
            (candidate) =>
                labelLayers.layers.topo.find(({ id }) => id === candidate.id)
                    ?.filter === null,
        );
        expect(layer?.filter).toEqual(["all"]);
    });

    // Mapbox reads a comparison without any expression in it as the old
    // filter syntax, which wants a property name: it throws on ["==", 1, 1].
    it("never sends a filter Mapbox would read as the old syntax", () => {
        const comparisons = ["==", "!=", "<", "<=", ">", ">="];
        for (const mode of ["topo", "satellite"] as const) {
            for (const hiking of [true, false]) {
                for (const { filter } of getLabelLayerFilters(mode, hiking)) {
                    const [op, left, right] = filter;
                    if (
                        comparisons.includes(op as string) &&
                        filter.length === 3
                    ) {
                        expect(
                            Array.isArray(left) || Array.isArray(right),
                        ).toBe(true);
                    }
                }
            }
        }
    });

    // The map re-renders on every GPS fix: Mapbox must get the same filters.
    it("returns the same filters every time", () => {
        expect(getLabelLayerFilters("topo", true)).toBe(
            getLabelLayerFilters("topo", true),
        );
    });
});
