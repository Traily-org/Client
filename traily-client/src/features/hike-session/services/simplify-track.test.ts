import type { LngLat } from "../types";
import { matchOnLine, measureLine, offsetBy } from "./polyline";
import { simplifyLine, SIMPLIFY_TOLERANCE_M } from "./simplify-track";

const START: LngLat = [6.1, 45.9];
const at = (east: number, north: number) => offsetBy(START, east, north);

describe("simplifyLine", () => {
    it("drops the points along a straight line", () => {
        const line = [at(0, 0), at(2, 50), at(-2, 100), at(0, 150)];
        expect(simplifyLine(line)).toEqual([line[0], line[3]]);
    });

    it("keeps the turns", () => {
        const line = [at(0, 0), at(0, 50), at(0, 100), at(50, 100)];
        expect(simplifyLine(line)).toEqual([line[0], line[2], line[3]]);
    });

    it("keeps the far side of a loop that ends where it starts", () => {
        const loop = [at(0, 0), at(100, 0), at(100, 100), at(0, 0)];
        expect(simplifyLine(loop)).toEqual(loop);
    });

    it("leaves lines too short to simplify as they are", () => {
        expect(simplifyLine([])).toEqual([]);
        expect(simplifyLine([START])).toEqual([START]);
        expect(simplifyLine([START, at(0, 1)])).toHaveLength(2);
    });

    it("stays close to a long winding track, with far fewer points", () => {
        const track = Array.from({ length: 20_000 }, (_, i) =>
            at(200 * Math.sin(i / 100) + (i % 2), i),
        );
        const simplified = simplifyLine(track);
        expect(simplified.length).toBeLessThan(track.length / 10);
        const line = measureLine(simplified);
        for (let i = 0; i < track.length; i += 500) {
            expect(matchOnLine(line, track[i]).distance).toBeLessThanOrEqual(
                SIMPLIFY_TOLERANCE_M + 0.01,
            );
        }
    });
});
