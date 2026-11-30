import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MAP_MIN_ZOOM } from "@/constants/config";

import {
    type CameraPadding,
    clampFollowZoom,
    DEFAULT_MAX_ZOOM,
    FOLLOW_ENTER_DURATION,
    FOLLOW_MAX_ZOOM,
    FOLLOW_MIN_ZOOM,
    FOLLOW_PITCH,
    FOLLOW_ZOOM,
    type FollowStop,
    getFollowPadding,
    getFollowStop,
    ROUTE_FRAME_DURATION,
} from "../components/hike-camera";
import { getTrailFocusPadding } from "../components/trail-focus-camera";
import {
    type FollowMotion,
    type FollowView,
    getAimBearing,
    getLookAheadZoom,
    getCameraDistance,
    getMagnetCenter,
    getReliefSamplePoints,
    smoothFollowView,
    startFollowMotion,
    getVisiblePitch,
    toReliefProfile,
} from "../services/hike-follow-view";
import type { MapHike } from "../types";

/**
 * Positions to wait after the map had no ground height (terrain not
 * loaded yet), so as not to ask again every second.
 */
const RELIEF_RETRY_STEPS = 4;

/** Camera moves of each platform's map, for the hike camera to drive. */
export interface HikeCameraControls {
    follow: (stop: FollowStop) => void;
    /** Fits the route, north up and flat. */
    frame: (
        route: [number, number][],
        padding: CameraPadding,
        duration: number,
    ) => void;
}

interface UseHikeCameraOptions {
    hike: MapHike | undefined;
    /** Room kept for the map chrome above the bottom safe area. */
    bottomOffset: number;
    controls: HikeCameraControls;
    onStopFollowing?: () => void;
    /** Tilt while following on flat ground: the map engine's maximum. */
    maxPitch?: number;
    /**
     * Ground heights of a map with a 3D terrain: the tilt then follows the
     * relief ahead. Without it, the tilt stays at `maxPitch`.
     */
    relief?: HikeCameraRelief;
}

export interface HikeCameraRelief {
    /** Ground height at a point, in meters; null while unknown. */
    elevationAt: (lngLat: [number, number]) => Promise<number | null>;
    /** The terrain's exaggeration, which steepens the slopes on screen. */
    exaggeration: number;
}

/**
 * Camera of the home map during a hike, shared by the native and web maps:
 * follows the walker while running, frames the whole route on pause, and
 * the route walked once the hike ends. The map reports its moves through
 * `handleMoveStart` and `handleMoveEnd`, and applies `zoomRange`.
 */
export function useHikeCamera({
    hike,
    bottomOffset,
    controls,
    onStopFollowing,
    maxPitch = FOLLOW_PITCH,
    relief,
}: UseHikeCameraOptions) {
    const insets = useSafeAreaInsets();
    const { width, height } = useWindowDimensions();
    const active = hike !== undefined;
    const paused = hike?.paused === true;
    const running = active && !paused;
    const following = running && hike.following;
    const [lng, lat] = hike?.position.lngLat ?? [0, 0];
    const heading = hike?.position.heading ?? 0;
    const route = hike?.route;

    // Zoom to follow at: the starting one, then the last one chosen by hand
    // while running, so recentering keeps it.
    const followZoomRef = useRef(FOLLOW_ZOOM);
    const wasFollowingRef = useRef(false);
    // Route of the hike in progress, framed once it ends.
    const lastRouteRef = useRef<[number, number][] | null>(null);
    // Framing of the last follow step, smoothed towards the next one.
    const motionRef = useRef<FollowMotion | null>(null);
    // Tilt after the relief ahead, measured after each step: the next step
    // uses it.
    const reliefPitchRef = useRef(maxPitch);
    const reliefRequestRef = useRef(0);
    // Positions to wait before measuring the relief again.
    const reliefWaitRef = useRef(0);
    const overviewPadding = getTrailFocusPadding(insets, bottomOffset);

    // Before following: a new hike starts afresh, and the effects run in
    // order.
    const frame = useEffectEvent((frameRoute: [number, number][]) => {
        controls.frame(frameRoute, overviewPadding, ROUTE_FRAME_DURATION);
    });
    const resetFollowing = useEffectEvent(() => {
        followZoomRef.current = FOLLOW_ZOOM;
        reliefPitchRef.current = maxPitch;
        reliefWaitRef.current = 0;
        motionRef.current = null;
    });
    useEffect(() => {
        if (route) lastRouteRef.current = route;
    }, [route]);
    useEffect(() => {
        if (active) {
            resetFollowing();
            return;
        }
        const last = lastRouteRef.current;
        lastRouteRef.current = null;
        if (last) frame(last);
    }, [active]);

    /** Measures the ground around `center`, for the next step's tilt. */
    const measureRelief = useEffectEvent(
        async (center: [number, number], view: FollowView) => {
            if (!hike || !relief) return;
            // The terrain wasn't there lately: try again a few positions
            // later.
            if (reliefWaitRef.current > 0) {
                reliefWaitRef.current--;
                return;
            }
            const request = ++reliefRequestRef.current;
            // The center's ground first: without it, nothing to compare to.
            const here = await relief.elevationAt(center);
            if (request !== reliefRequestRef.current) return;
            if (here === null) {
                reliefWaitRef.current = RELIEF_RETRY_STEPS;
                return;
            }
            const cameraDistance = getCameraDistance(
                view.zoom,
                center[1],
                height,
            );
            const { behind, ahead } = getReliefSamplePoints(
                center,
                view.bearing,
                hike.upcomingRoute,
                hike.offTrail,
                cameraDistance,
                maxPitch,
            );
            const points = [...behind, ...ahead];
            const elevations = await Promise.all(
                points.map(relief.elevationAt),
            );
            // A newer measure started meanwhile.
            if (request !== reliefRequestRef.current) return;
            reliefPitchRef.current = getVisiblePitch(
                toReliefProfile(center, view.bearing, here, points, elevations),
                cameraDistance,
                maxPitch,
                relief.exaggeration,
            );
        },
    );

    const follow = useEffectEvent((entering: boolean) => {
        if (!hike) return;
        const { lngLat, heading: walkerHeading } = hike.position;
        const center = getMagnetCenter(
            lngLat,
            hike.upcomingRoute,
            hike.offTrail,
        );
        const bearing = getAimBearing(
            center,
            walkerHeading,
            hike.upcomingRoute,
            hike.offTrail,
        );
        const pitch = relief ? reliefPitchRef.current : maxPitch;
        const target: FollowView = {
            bearing,
            pitch,
            zoom: getLookAheadZoom(
                center,
                hike.upcomingRoute,
                hike.offTrail,
                bearing,
                pitch,
                { width, height },
                followZoomRef.current,
            ),
        };
        const motion =
            entering || !motionRef.current
                ? startFollowMotion(target)
                : smoothFollowView(motionRef.current, target);
        motionRef.current = motion;
        controls.follow(
            getFollowStop(
                center,
                motion.view,
                getFollowPadding(height),
                entering,
            ),
        );
        void measureRelief(center, motion.view);
    });
    useEffect(() => {
        if (!following) {
            wasFollowingRef.current = false;
            return;
        }
        const entering = !wasFollowingRef.current;
        wasFollowingRef.current = true;
        follow(entering);
    }, [following, lng, lat, heading]);

    const frameHikeRoute = useEffectEvent(() => {
        if (!hike) return;
        controls.frame(hike.route, overviewPadding, ROUTE_FRAME_DURATION);
    });
    // Only when the pause starts: the map is free to move meanwhile.
    useEffect(() => {
        if (paused) frameHikeRoute();
    }, [paused]);

    // The zoom range applies once the camera reached the walker: applied
    // earlier, it would jump the zoom and cut the move short.
    const [zoomLimited, setZoomLimited] = useState(false);
    useEffect(() => {
        if (!running) return;
        const timer = setTimeout(
            () => setZoomLimited(true),
            FOLLOW_ENTER_DURATION,
        );
        return () => {
            clearTimeout(timer);
            setZoomLimited(false);
        };
    }, [running]);

    return {
        zoomRange: zoomLimited
            ? { min: FOLLOW_MIN_ZOOM, max: FOLLOW_MAX_ZOOM }
            : { min: MAP_MIN_ZOOM, max: DEFAULT_MAX_ZOOM },
        /** A move starts: by hand, it stops following the walker. */
        handleMoveStart(userInteraction: boolean) {
            if (userInteraction && following) onStopFollowing?.();
        },
        /** A move ended: a zoom chosen by hand while running is kept. */
        handleMoveEnd(zoom: number, userInteraction: boolean) {
            if (running && userInteraction) {
                followZoomRef.current = clampFollowZoom(zoom);
            }
        },
    };
}
