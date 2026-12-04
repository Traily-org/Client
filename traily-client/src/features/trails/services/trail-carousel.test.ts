import type { TrailRoute } from "../types";
import { carouselOrder, swipeDismisses, swipeStep } from "./trail-carousel";

/** Short trail around `[lng, lat]`. */
function trail(id: string, lng: number, lat: number): TrailRoute {
    return {
        id,
        name: id,
        difficulty: "easy",
        route: [
            [lng - 0.01, lat],
            [lng + 0.01, lat],
        ],
    };
}

// On a line going east from "start": near, middle, far. "north" is fewer
// degrees away than "middle", but at 45° a degree of longitude is shorter:
// "middle" (0.1° east, about 0.07°) comes before "north" (0.08° north).
const START = trail("start", 5, 45);
const NEAR = trail("near", 5.02, 45);
const MIDDLE = trail("middle", 5.1, 45);
const FAR = trail("far", 5.3, 45);
const NORTH = trail("north", 5, 45.08);
const TRAILS = [FAR, MIDDLE, START, NORTH, NEAR];

describe("carouselOrder", () => {
    it("starts from the anchor, then goes from nearest to farthest", () => {
        expect(carouselOrder(TRAILS, "start")).toEqual([
            "start",
            "near",
            "middle",
            "north",
            "far",
        ]);
    });

    it("is empty when the anchor is not loaded", () => {
        expect(carouselOrder(TRAILS, "gone")).toEqual([]);
    });
});

describe("swipeStep", () => {
    it("moves on the way the preview was dragged, far enough", () => {
        expect(swipeStep(-80, 0)).toBe(1);
        expect(swipeStep(80, 0)).toBe(-1);
        expect(swipeStep(-30, 0)).toBeNull();
    });

    it("follows a flick, even against the drag before it", () => {
        // 30 points left, then a quick flick to the right.
        expect(swipeStep(-30, 1.2)).toBe(-1);
        expect(swipeStep(-90, 1.2)).toBe(-1);
        expect(swipeStep(20, -0.8)).toBe(1);
    });
});

describe("swipeDismisses", () => {
    it("deselects on a drag down far enough, or a flick down", () => {
        expect(swipeDismisses(80, 0)).toBe(true);
        expect(swipeDismisses(20, 0.9)).toBe(true);
        expect(swipeDismisses(30, 0)).toBe(false);
    });

    it("keeps the trail when flicked back up", () => {
        expect(swipeDismisses(80, -0.9)).toBe(false);
    });
});
