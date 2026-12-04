import { act, renderHook } from "@testing-library/react-native";

import { type Bounds, getBounds } from "@/utils/bounds";

import { savedTrails } from "../services/saved-trails";
import * as nearbyArea from "../services/nearby-area";
import * as trailsService from "../services/trails-service";
import { getTrailDetails, getTrailRoute } from "../services/trails-service";
import { useHomeMapTrails } from "./use-home-map-trails";

// The whole Annecy area, every mock trail included.
const ANNECY: Bounds = [5.8, 45.5, 6.5, 46.1];

function semnozBounds(): Bounds {
    const route = getTrailRoute("semnoz")?.route;
    if (!route) throw new Error("semnoz has no route");
    return getBounds(route);
}

describe("useHomeMapTrails", () => {
    it("loads the trails around the map once it reports its viewport", () => {
        const { result } = renderHook(() =>
            useHomeMapTrails({ zoomFocus: true }),
        );
        expect(result.current.trails).toEqual([]);

        act(() => result.current.updateViewport({ bounds: ANNECY, zoom: 9 }));
        const ids = result.current.trails.map((trail) => trail.id);
        expect(ids).toEqual(expect.arrayContaining(["semnoz", "parmelan"]));
        expect(result.current.trails.every((trail) => trail.color)).toBe(true);
        expect(result.current.focusedTrailId).toBeUndefined();
    });

    it("previews a touched trail and pins its points of interest up close", () => {
        const { result } = renderHook(() =>
            useHomeMapTrails({ zoomFocus: true }),
        );
        act(() => result.current.updateViewport({ bounds: ANNECY, zoom: 9 }));
        act(() => result.current.focusTrail("semnoz"));
        expect(result.current.previewTrailId).toBe("semnoz");
        // Too far out for the pins.
        expect(result.current.pins).toEqual([]);

        act(() =>
            result.current.updateViewport({ bounds: semnozBounds(), zoom: 12 }),
        );
        const points = getTrailDetails("semnoz")?.pointsOfInterest ?? [];
        expect(result.current.pins.map((pin) => pin.id)).toEqual(
            points.map((point) => point.id),
        );

        act(() => result.current.viewPin(points[0].id));
        expect(result.current.viewedPhoto).toEqual({
            url: points[0].photo.url,
            caption: points[0].title,
            credit: points[0].photo.credit,
        });
        act(() => result.current.closePhoto());
        expect(result.current.viewedPhoto).toBeNull();

        act(() => result.current.closeFocus());
        expect(result.current.previewTrailId).toBeUndefined();
    });

    it("swipes from a touched trail to the nearest ones and back", () => {
        const { result } = renderHook(() =>
            useHomeMapTrails({ zoomFocus: true }),
        );
        act(() => result.current.updateViewport({ bounds: ANNECY, zoom: 9 }));
        act(() => result.current.focusTrail("semnoz"));
        // A touched trail is framed by the map itself.
        expect(result.current.framedTrail?.trailId).toBeUndefined();
        const order = result.current.previewOrder;
        expect(order[0]).toBe("semnoz");
        expect(order.length).toBeGreaterThan(2);

        act(() => result.current.showNeighbor(1));
        expect(result.current.previewTrailId).toBe(order[1]);
        expect(result.current.framedTrail?.trailId).toBe(order[1]);
        act(() => result.current.showNeighbor(1));
        expect(result.current.previewTrailId).toBe(order[2]);
        // The order holds while swiping, even when the map loads more trails.
        act(() => result.current.updateViewport({ bounds: ANNECY, zoom: 12 }));
        expect(result.current.previewOrder).toEqual(order);

        // Back the same way, to the trail the swipes started from.
        act(() => result.current.showNeighbor(-1));
        act(() => result.current.showNeighbor(-1));
        expect(result.current.previewTrailId).toBe("semnoz");
        // Nothing before the first trail.
        act(() => result.current.showNeighbor(-1));
        expect(result.current.previewTrailId).toBe("semnoz");

        act(() => result.current.closeFocus());
        expect(result.current.previewTrailId).toBeUndefined();
        expect(result.current.framedTrail?.trailId).toBeUndefined();
    });

    it("focuses the only trail left in the middle when zooming in on it", () => {
        const { result } = renderHook(() =>
            useHomeMapTrails({ zoomFocus: true }),
        );
        act(() =>
            result.current.updateViewport({ bounds: semnozBounds(), zoom: 14 }),
        );
        expect(result.current.previewTrailId).toBe("semnoz");
    });

    it("shows only the trail picked for the hike, without a preview", () => {
        const { result, rerender } = renderHook(
            (props: { selectedTrailId?: string }) =>
                useHomeMapTrails({ zoomFocus: false, ...props }),
            { initialProps: {} },
        );
        act(() => result.current.updateViewport({ bounds: ANNECY, zoom: 9 }));
        act(() => result.current.focusTrail("parmelan"));

        rerender({ selectedTrailId: "semnoz" });
        expect(result.current.trails.map((trail) => trail.id)).toEqual([
            "semnoz",
        ]);
        expect(result.current.selectedRoute).toBe(
            getTrailRoute("semnoz")?.route,
        );
        expect(result.current.focusedTrailId).toBe("semnoz");
        expect(result.current.previewTrailId).toBeUndefined();

        act(() => result.current.focusTrail("parmelan"));
        expect(result.current.focusedTrailId).toBe("semnoz");

        // Dropping the trail doesn't bring the old preview back.
        rerender({});
        expect(result.current.previewTrailId).toBeUndefined();
    });

    it("keeps the trail picked for the hike on the phone", () => {
        const { rerender } = renderHook(
            (selectedTrailId: string | undefined) =>
                useHomeMapTrails({ zoomFocus: true, selectedTrailId }),
            { initialProps: undefined as string | undefined },
        );
        expect(savedTrails.get("parmelan")).toBeUndefined();

        rerender("parmelan");
        expect(savedTrails.get("parmelan")).toEqual(
            getTrailDetails("parmelan"),
        );
    });

    it("frames the trail picked right after swiping to it", () => {
        const { result, rerender } = renderHook(
            (props: { selectedTrailId?: string }) =>
                useHomeMapTrails({ zoomFocus: true, ...props }),
            { initialProps: {} },
        );
        act(() => result.current.updateViewport({ bounds: ANNECY, zoom: 9 }));
        act(() => result.current.focusTrail("semnoz"));
        act(() => result.current.showNeighbor(1));
        const swiped = result.current.framedTrail;
        if (!swiped) throw new Error("the swipe framed nothing");

        // The map was moved meanwhile: picking the trail frames it again.
        rerender({ selectedTrailId: swiped.trailId });
        expect(result.current.framedTrail?.trailId).toBe(swiped.trailId);
        expect(result.current.framedTrail).not.toBe(swiped);
    });

    it("frames a trail swiped to once the map loaded another area", () => {
        const { result } = renderHook(() =>
            useHomeMapTrails({ zoomFocus: true }),
        );
        act(() => result.current.updateViewport({ bounds: ANNECY, zoom: 9 }));
        act(() => result.current.focusTrail("semnoz"));
        act(() => result.current.showNeighbor(1));
        const [, near, far] = result.current.previewOrder;

        // The swipes moved the map: the new area no longer has `far`.
        jest.spyOn(nearbyArea, "nextNearbyArea").mockReturnValueOnce(ANNECY);
        jest.spyOn(trailsService, "getTrailsInArea").mockReturnValueOnce(
            ["semnoz", near].map((id) => getTrailRoute(id)!),
        );
        act(() => result.current.updateViewport({ bounds: ANNECY, zoom: 12 }));
        expect(result.current.previewTrailId).toBe(near);

        act(() => result.current.showNeighbor(1));
        expect(result.current.previewTrailId).toBe(far);
        expect(result.current.framedTrail?.trailId).toBe(far);
        expect(result.current.trails.map((trail) => trail.id)).toContain(far);
    });
});
