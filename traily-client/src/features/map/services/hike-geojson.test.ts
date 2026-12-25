import { toHikeGeoJSON } from "./hike-geojson";

const A: [number, number] = [6.1, 45.8];
const B: [number, number] = [6.2, 45.8];
const C: [number, number] = [6.3, 45.8];

describe("toHikeGeoJSON", () => {
    it("draws nothing without a hike", () => {
        expect(toHikeGeoJSON(undefined).features).toEqual([]);
    });

    it("draws a line per stretch of the track, apart across a pause", () => {
        const { features } = toHikeGeoJSON({
            walkedRoute: [],
            position: { lngLat: C, heading: 0 },
            rejoin: null,
            track: [[A, B], [C], [B, C]],
        });
        expect(
            features.map(({ properties, geometry }) => [
                properties.kind,
                geometry.coordinates,
            ]),
        ).toEqual([
            ["track", [A, B]],
            ["track", [B, C]],
        ]);
    });

    it("draws the walked part and the way back to the route", () => {
        const { features } = toHikeGeoJSON({
            walkedRoute: [A, B],
            position: { lngLat: C, heading: 0 },
            rejoin: B,
            track: [],
        });
        expect(features.map(({ properties }) => properties.kind)).toEqual([
            "walked",
            "rejoin",
        ]);
    });
});
