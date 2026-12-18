import { useEffect, useState } from "react";

import type { ViewedPhoto } from "@/components/photo-viewer";
import { mapOverlayColors } from "@/constants/theme-colors";
import type { FramedTrail, MapTrail, PhotoPin } from "@/features/map";
import type { Bounds, Viewport } from "@/utils/bounds";

import { DIFFICULTY } from "../components/trail-difficulty";
import { nextNearbyArea } from "../services/nearby-area";
import { savedTrails } from "../services/saved-trails";
import { carouselOrder } from "../services/trail-carousel";
import {
    dismissFocus,
    focusAfterViewport,
    focusByPress,
    focusBySwipe,
    NO_FOCUS,
    type TrailFocusState,
} from "../services/trail-focus";
import {
    getTrailDetails,
    getTrailRoute,
    getTrailsInArea,
} from "../services/trails-service";
import type { PointOfInterest, TrailRoute } from "../types";

/**
 * Zoomed out further, the focused trail's photo pins hide: they would
 * cover a route only a few pixels long.
 */
const PINS_MIN_ZOOM = 11;

// Shared default, so the pins stay the same object between renders.
const NO_POINTS: PointOfInterest[] = [];

interface HomeMapTrails {
    /** Area the trails were loaded for, null before the map reported one. */
    area: Bounds | null;
    trails: TrailRoute[];
    /** Zoom the map last settled on. */
    zoom: number;
    focus: TrailFocusState;
    /**
     * Order the preview's swipes go through, set by the first swipe: the
     * trail they started from, then the others from nearest to farthest
     * (see trail-carousel). Kept while swiping, so trails loaded meanwhile
     * don't shift it.
     */
    swipeOrder: string[];
    /**
     * Last trail the map was asked to frame: swiped to, or picked for the
     * hike. A new object for each request, so picking the trail just
     * swiped to frames it again.
     */
    framing: FramedTrail | null;
}

const INITIAL: HomeMapTrails = {
    area: null,
    trails: [],
    zoom: 0,
    focus: NO_FOCUS,
    swipeOrder: [],
    framing: null,
};

/** Frames the trail picked for the hike, if any. */
function framingOf(selectedTrailId: string | undefined): FramedTrail | null {
    return selectedTrailId ? { trailId: selectedTrailId } : null;
}

interface UseHomeMapTrailsOptions {
    /** Lets zooming in on a trail focus it. Off during a hike. */
    zoomFocus: boolean;
    /**
     * Trail picked for the hike. While there is one, it is the only trail on
     * the map and keeps the focus, without a preview: the hike card stands
     * for it.
     */
    selectedTrailId?: string;
}

/** Each trail in the color of its difficulty. */
function toMapTrails(trails: TrailRoute[]): MapTrail[] {
    return trails.map((trail) => ({
        ...trail,
        color: mapOverlayColors[DIFFICULTY[trail.difficulty].route],
    }));
}

/**
 * Trails of the home map and the one in focus, with its points of interest
 * as photo pins (as on the trail sheet) and the photo opened from one. Fed
 * with the map's viewport each time it settles: loads the screen plus a
 * margin (again only once the screen leaves that area), then updates the
 * focus (see trail-focus). A trail picked for the hike replaces all that.
 */
export function useHomeMapTrails({
    zoomFocus,
    selectedTrailId,
}: UseHomeMapTrailsOptions) {
    const [state, setState] = useState(() => ({
        ...INITIAL,
        framing: framingOf(selectedTrailId),
    }));
    const [viewedPhoto, setViewedPhoto] = useState<ViewedPhoto | null>(null);
    // A trail picked or dropped resets the focus: a preview left from before
    // must not come back once the hike's trail is removed.
    const [lastSelectedId, setLastSelectedId] = useState(selectedTrailId);
    if (selectedTrailId !== lastSelectedId) {
        setLastSelectedId(selectedTrailId);
        setState((current) => ({
            ...current,
            focus: NO_FOCUS,
            framing: framingOf(selectedTrailId),
        }));
    }
    const selected = selectedTrailId
        ? getTrailRoute(selectedTrailId)
        : undefined;

    // Still there after a restart without network.
    useEffect(() => {
        const details = selectedTrailId && getTrailDetails(selectedTrailId);
        if (details) void savedTrails.save(details);
    }, [selectedTrailId]);

    function updateViewport(viewport: Viewport) {
        setState((current) => {
            const area = nextNearbyArea(viewport.bounds, current.area);
            const trails = area ? getTrailsInArea(area) : current.trails;
            const focus = focusAfterViewport(
                current.focus,
                viewport,
                trails,
                zoomFocus && !selected,
            );
            if (
                !area &&
                focus === current.focus &&
                viewport.zoom === current.zoom
            ) {
                return current;
            }
            return {
                ...current,
                area: area ?? current.area,
                trails,
                zoom: viewport.zoom,
                focus,
            };
        });
    }

    function focusTrail(trailId: string) {
        if (selected) return;
        setState((current) => ({ ...current, focus: focusByPress(trailId) }));
    }

    const previewTrailId = selected ? undefined : state.focus.focus?.trailId;
    // A swipe goes on in the order of the first swipe; any other focus
    // starts a new order from its trail.
    const order = !previewTrailId
        ? []
        : state.focus.focus?.source === "swipe"
          ? state.swipeOrder
          : carouselOrder(state.trails, previewTrailId);
    // A trail not among the loaded ones still gets its card, alone.
    const previewOrder =
        previewTrailId && !order.includes(previewTrailId)
            ? [previewTrailId]
            : order;

    /** Swipe on the preview: shows the next (1) or previous (-1) trail. */
    function showNeighbor(step: 1 | -1) {
        if (!previewTrailId) return;
        const trailId =
            previewOrder[previewOrder.indexOf(previewTrailId) + step];
        if (!trailId) return;
        setState((current) => ({
            ...current,
            focus: focusBySwipe(trailId),
            swipeOrder: previewOrder,
            framing: { trailId },
        }));
    }

    function closeFocus() {
        setState((current) => {
            const focus = dismissFocus(current.focus);
            return focus === current.focus ? current : { ...current, focus };
        });
    }

    // Swiped to: framed by the map even when it is no longer among the
    // loaded trails (the swipes moved the map to another area).
    const swipedTrailId =
        state.focus.focus?.source === "swipe"
            ? state.focus.focus.trailId
            : undefined;
    const swipedRoute =
        previewTrailId === swipedTrailId &&
        swipedTrailId &&
        !state.trails.some((trail) => trail.id === swipedTrailId)
            ? getTrailRoute(swipedTrailId)
            : undefined;
    const shownTrails = selected
        ? [selected]
        : swipedRoute
          ? [...state.trails, swipedRoute]
          : state.trails;
    // Only the trail picked for the hike while there is one, otherwise the
    // trail swiped to (a pressed trail is framed by the map itself).
    const framedTrail =
        state.framing &&
        state.framing.trailId === (selected?.id ?? swipedTrailId)
            ? state.framing
            : undefined;

    const focusedTrailId = selected?.id ?? previewTrailId;
    const focused = focusedTrailId
        ? getTrailDetails(focusedTrailId)
        : undefined;
    const points =
        focused && state.zoom >= PINS_MIN_ZOOM
            ? focused.pointsOfInterest
            : NO_POINTS;
    const pins: PhotoPin[] = points.map((point) => ({
        id: point.id,
        lngLat: point.lngLat,
        photoUrl: point.photo.url,
        label: point.title,
    }));

    function viewPin(pinId: string) {
        const point = points.find((candidate) => candidate.id === pinId);
        if (!point) return;
        setViewedPhoto({
            url: point.photo.url,
            caption: point.title,
            credit: point.photo.credit,
        });
    }

    return {
        trails: toMapTrails(shownTrails),
        /** Route of the trail picked for the hike, followed by the walker. */
        selectedRoute: selected?.route,
        focusedTrailId,
        /** Trail whose preview card shows, none while a trail is picked. */
        previewTrailId,
        /** Trail the map frames: picked for the hike, or swiped to. */
        framedTrail,
        /**
         * Trails the preview swipes through, the previewed one included:
         * its neighbors peek on each side.
         */
        previewOrder,
        showNeighbor,
        pins,
        viewedPhoto,
        updateViewport,
        focusTrail,
        closeFocus,
        viewPin,
        closePhoto: () => setViewedPhoto(null),
    };
}
