// Jest reloads this module after the environment is set for each test.
function loadMapStyles(): typeof import("./map-styles") {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("./map-styles");
}

describe("map styles", () => {
    beforeEach(() => {
        jest.resetModules();
        process.env.EXPO_PUBLIC_MAPTILER_KEY = "test-key";
    });
    afterEach(() => {
        jest.restoreAllMocks();
        delete process.env.EXPO_PUBLIC_MAPTILER_KEY;
    });

    it("loads the selected style, adds the given route and caches the response", async () => {
        const fetchMock = jest.spyOn(globalThis, "fetch").mockResolvedValue({
            ok: true,
            json: async () => ({
                version: 8,
                sources: { base: {} },
                layers: [{ id: "base" }],
            }),
        } as Response);
        const { getMapStyle } = loadMapStyles();
        const route: [number, number][] = [
            [6.1, 45.8],
            [6.2, 45.9],
        ];
        const style = await getMapStyle("satellite", route);
        await getMapStyle("satellite");
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock).toHaveBeenCalledWith(
            "https://api.maptiler.com/maps/hybrid/style.json?key=test-key",
        );
        expect(style.sources).toMatchObject({
            base: {},
            route: { type: "geojson" },
        });
        expect(style.layers).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    id: "route-line",
                    paint: expect.objectContaining({ "line-color": "#ff3b30" }),
                }),
            ]),
        );
    });

    it("retries a failed request", async () => {
        const fetchMock = jest
            .spyOn(globalThis, "fetch")
            .mockResolvedValueOnce({ ok: false, status: 503 } as Response)
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({ version: 8, sources: {}, layers: [] }),
            } as Response);
        const { getMapStyle } = loadMapStyles();
        await expect(getMapStyle("topo")).rejects.toThrow("HTTP 503");
        await expect(getMapStyle("topo")).resolves.toMatchObject({
            version: 8,
        });
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("rejects without calling MapTiler when the key is missing", async () => {
        delete process.env.EXPO_PUBLIC_MAPTILER_KEY;
        const fetchMock = jest.spyOn(globalThis, "fetch");
        const { getMapStyle } = loadMapStyles();
        await expect(getMapStyle("topo")).rejects.toThrow(
            "EXPO_PUBLIC_MAPTILER_KEY is not set",
        );
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("shades the satellite imagery with the relief, under the labels", async () => {
        jest.spyOn(globalThis, "fetch").mockResolvedValue({
            ok: true,
            json: async () => ({
                version: 8,
                sources: {},
                layers: [
                    { id: "imagery", type: "raster" },
                    { id: "labels", type: "symbol" },
                ],
            }),
        } as Response);
        const { getMapStyle } = loadMapStyles();
        const style = await getMapStyle("satellite");
        const layerIds = (style.layers as { id: string }[]).map(
            (layer) => layer.id,
        );
        expect(layerIds).toEqual([
            "imagery",
            "traily-relief",
            "traily-contour",
            "traily-contour-index",
            "labels",
        ]);
        expect(style.sources).toMatchObject({
            "traily-relief": {
                type: "raster-dem",
                url: "https://api.maptiler.com/tiles/terrain-rgb-v2/tiles.json?key=test-key",
            },
            "traily-contours": {
                type: "vector",
                url: "https://api.maptiler.com/tiles/contours-v2/tiles.json?key=test-key",
            },
        });
    });

    it("lists the attributions MapTiler requires on the web map", () => {
        const { MAP_ATTRIBUTIONS } = loadMapStyles();
        expect(
            MAP_ATTRIBUTIONS.map((attribution) => attribution.label),
        ).toEqual(["© MapTiler", "© OpenStreetMap contributors"]);
    });
});
