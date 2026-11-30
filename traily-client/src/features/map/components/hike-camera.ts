import type { FollowView } from "../services/hike-follow-view";

/**
 * Zoom range while the hike runs: from the whole valley around to the
 * path.
 */
export const FOLLOW_MIN_ZOOM = 11;
export const FOLLOW_MAX_ZOOM = 18;
/**
 * Zoom the camera follows the walker at when the hike starts: as close as
 * the range allows, on the path right ahead.
 */
export const FOLLOW_ZOOM = FOLLOW_MAX_ZOOM;
/**
 * MapLibre's own max zoom, given back explicitly once the hike stops
 * running: an unset max may keep the last one on native.
 */
export const DEFAULT_MAX_ZOOM = 22;

/**
 * Tilt while following, to show more of the way ahead and lay the relief
 * out in front of the walker: MapLibre's maximum, on both platforms.
 */
export const FOLLOW_PITCH = 60;

/**
 * Move onto the walker when following starts (start, resume, recenter), in
 * ms. The zoom range applies once it is over, so it doesn't cut it short.
 */
export const FOLLOW_ENTER_DURATION = 900;
/**
 * Move between two positions while following, in ms. As long as the
 * position updates (every second), so the camera glides without stopping.
 */
export const FOLLOW_STEP_DURATION = 1000;

/** Move framing the whole route, on pause or once the hike ends, in ms. */
export const ROUTE_FRAME_DURATION = 900;

/**
 * Share of the screen height kept clear at the top while following: the
 * walker sits at 70 % of the height, low enough to see the way ahead, above
 * the hike buttons.
 */
const FOLLOW_TOP_SHARE = 0.4;
/**
 * Where the followed point sits, as a share of the height from the bottom:
 * in the middle of what the top padding leaves.
 */
export const FOLLOW_FOCUS_FROM_BOTTOM = (1 - FOLLOW_TOP_SHARE) / 2;

export interface CameraPadding {
    top: number;
    right: number;
    bottom: number;
    left: number;
}

/** Camera position while following the walker. */
export interface FollowStop {
    center: [number, number];
    /** Left out to keep the map's zoom, e.g. while a pinch changes it. */
    zoom?: number;
    bearing: number;
    pitch: number;
    padding: CameraPadding;
    duration: number;
    easing: "linear" | "ease";
}

export function getFollowPadding(screenHeight: number): CameraPadding {
    return {
        top: Math.round(screenHeight * FOLLOW_TOP_SHARE),
        right: 0,
        bottom: 0,
        left: 0,
    };
}

export function clampFollowZoom(zoom: number): number {
    return Math.min(Math.max(zoom, FOLLOW_MIN_ZOOM), FOLLOW_MAX_ZOOM);
}

/**
 * Camera over `center` (the walker, drawn onto the trail), framed by
 * `view` (see `hike-follow-view`). Entering (start, resume, recenter)
 * eases in; then each new position glides linearly.
 */
export function getFollowStop(
    center: [number, number],
    view: FollowView,
    padding: CameraPadding,
    entering: boolean,
): FollowStop {
    return {
        center,
        zoom: clampFollowZoom(view.zoom),
        bearing: view.bearing,
        pitch: view.pitch,
        padding,
        duration: entering ? FOLLOW_ENTER_DURATION : FOLLOW_STEP_DURATION,
        easing: entering ? "ease" : "linear",
    };
}

/** How often the hike camera measures the relief and moves on the rail. */
export interface HikeCameraPace {
    /** Walker positions between two relief measures while following. */
    reliefEverySteps: number;
    /** Least time between two relief measures on the rail, in ms. */
    railReliefMs: number;
    /**
     * Least time between two camera moves sent to the map on the rail, in
     * ms, each a glide of `railGlideMs`: the map smooths out the frames
     * that come late, without starting a new animation on every frame.
     */
    railSendMs: number;
    railGlideMs: number;
}

/** Relief at each position, rail moves every other frame. */
export const DEFAULT_HIKE_CAMERA_PACE: HikeCameraPace = {
    reliefEverySteps: 1,
    railReliefMs: 500,
    railSendMs: 33,
    railGlideMs: 50,
};
