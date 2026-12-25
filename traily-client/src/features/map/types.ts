import type { SharedValue } from "react-native-reanimated";

import type { Viewport } from "@/utils/bounds";

/**
 * Trail drawn on the home map. Kept to what the map needs, so the map
 * feature doesn't depend on the trails feature.
 */
export interface MapTrail {
    id: string;
    /** Read by screen readers. */
    name: string;
    /** `[longitude, latitude]` points, start first. */
    route: [number, number][];
    /** Color of its route, e.g. by difficulty. The mode's red otherwise. */
    color?: string;
}

/** Shared by the native and web `TrailyMap`, which must expose the same API. */
/** A request to frame a trail: a new object frames it again. */
export interface FramedTrail {
    trailId: string;
}

export interface TrailyMapProps {
    /**
     * Extra space kept clear above the bottom safe area for the map chrome
     * (legal notices), e.g. when buttons are overlaid on the
     * bottom of the map.
     */
    bottomOffset?: number;
    /**
     * Trails drawn on the map: their start point when zoomed out, their
     * whole route closer in.
     */
    trails?: MapTrail[];
    /** Drawn above the others, e.g. the trail picked for the hike. */
    highlightedTrailId?: string;
    /**
     * Drawn on top and wider while the others fade back, with a cross at
     * its end, as on the trail sheet's map.
     */
    focusedTrailId?: string;
    /**
     * Trail to frame, e.g. the one picked for the hike, which may be
     * anywhere when picked from the search. Framed each time a new object
     * comes, even for the same trail.
     */
    framedTrail?: FramedTrail;
    /** Photo thumbnails pinned on the map, e.g. the focused trail's spots. */
    pins?: PhotoPin[];
    /** Touching a pin, e.g. to show its photo in large. */
    onPressPin?: (pinId: string) => void;
    /**
     * Touch or long press on a trail's route or start point (click or right
     * click on the web). The map frames the trail first, keeping room for
     * the controls and a preview at the bottom.
     */
    onPressTrail?: (trailId: string) => void;
    /** Touching the map anywhere but on a trail. */
    onPressMap?: () => void;
    /**
     * Area and zoom shown on screen, once the map has loaded and each time
     * it stops moving (not on every frame of a pan or zoom).
     */
    onViewportChange?: (viewport: Viewport) => void;
    /**
     * Hike in progress: the map shows the walker and drives the camera
     * (see `MapHike`). Once it goes, the map frames the route walked, north
     * up and flat, back to the exploration view.
     */
    hike?: MapHike;
    /** The map was moved by hand while the camera followed the walker. */
    onStopFollowing?: () => void;
    /**
     * The camera was dragged off the route's rail, past its magnet: the
     * map now moves freely (see `MapHike.onRail`).
     */
    onLeaveRail?: () => void;
    /**
     * Written with the map's bearing (degrees clockwise from north) each
     * time the camera turns, without a render: e.g. for a compass.
     */
    bearing?: SharedValue<number>;
    /**
     * Bumped to turn the map north up, keeping where it looks, how close
     * and how tilted: the compass outside a running hike, whose camera
     * turns the map itself.
     */
    northRequest?: number;
}

/** Where the walker is, and the way they face. */
export interface MapHikePosition {
    /** `[longitude, latitude]`. */
    lngLat: [number, number];
    /** Direction of travel, in degrees clockwise from north. */
    heading: number;
}

/**
 * Hike shown on the home map. Running, the camera follows the walker: map
 * turned to their heading, tilted, the walker low on the screen to show the
 * way ahead, zoom kept between 11 and 18. Paused, it shows the whole route,
 * north up and flat, free to move.
 */
export interface MapHike {
    /** Route of the trail followed, `[longitude, latitude]`, start first. */
    route: [number, number][];
    position: MapHikePosition;
    /** Part of the route already walked, drawn faded, start first. */
    walkedRoute: [number, number][];
    /**
     * Part of the route still ahead, from the walker's progress to the end:
     * the camera keeps its next stretch on screen.
     */
    upcomingRoute: [number, number][];
    /** The walker left the route: the camera faces their own heading. */
    offTrail: boolean;
    /**
     * Off the route, the point to head back to on it: a dotted line leads
     * there from the walker, and the camera keeps it on screen as far as
     * it can. Null on the route.
     */
    rejoin: [number, number] | null;
    /**
     * The walker's own track, as the GPS recorded it, one line per stretch
     * between pauses, detours included:
     * a thin line over the route, start first.
     */
    track: [number, number][][];
    paused: boolean;
    /**
     * The camera follows the walker. Ignored while paused. Turn it off when
     * `onStopFollowing` fires, back on to recenter.
     */
    following: boolean;
    /**
     * While running, dragging the map moves the camera on the route's
     * magnetic rail (on maps that have one). Dragged off past the magnet,
     * the map moves freely: turn it off when `onLeaveRail` fires, back on
     * to put the camera back on the rail where it is closest.
     */
    onRail: boolean;
    /**
     * How the camera turns the map while it follows or rides the rail:
     * towards the way ahead, or north up.
     */
    orientation: HikeOrientation;
}

/** Map turned towards the way ahead, or north up. */
export type HikeOrientation = "heading" | "north";

/** Photo thumbnail pinned on the map, e.g. a point of interest. */
export interface PhotoPin {
    id: string;
    /** `[longitude, latitude]`. */
    lngLat: [number, number];
    photoUrl: string;
    /** Read by screen readers. */
    label: string;
}

/** Shared by the native and web `TrailRouteMap`. */
export interface TrailRouteMapProps {
    /** `[longitude, latitude]` points, start first. */
    route: [number, number][];
    /** Color of the route and its ends. The mode's red otherwise. */
    color?: string;
    pins?: PhotoPin[];
    /** Touching a pin, e.g. to show its photo in large. */
    onPressPin?: (pinId: string) => void;
    /**
     * False for a still view (gestures and pins off), e.g. a preview that
     * opens the full map when touched. True by default.
     */
    interactive?: boolean;
    /**
     * Room taken by the system bars over a full-screen map: the framing
     * keeps the route clear of it, and the Mapbox logo above it.
     */
    safeArea?: { top: number; bottom: number };
}
