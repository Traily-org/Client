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
    getCameraDistance,
    getLookAheadZoom,
    getReliefSamplePoints,
    getVisiblePitch,
    smoothFollowView,
    startFollowMotion,
    toReliefProfile,
    turnBetween,
} from "../services/hike-follow-view";
import {
    clampToRoute,
    dragToRailMeters,
    measureRoute,
    pointOnRoute,
    RAIL_GLIDE_HALF_LIFE_MS,
    railBearing,
    routeFrom,
    walkerRailDistance,
} from "../services/hike-rail";
import type { MapHike } from "../types";

type LngLat = [number, number];

/**
 * Positions to wait after the map had no ground height (terrain not
 * loaded yet), so as not to ask again every second.
 */
const RELIEF_RETRY_STEPS = 4;
/** Positions between two lines of the development log. */
const DEBUG_EVERY_STEPS = 3;

/**
 * On the rail, time for the bearing and tilt to cover most of the way to
 * the route's (63 %), in ms: they turn with the bends without jerking.
 */
const RAIL_SMOOTHING_MS = 220;
/** Least time between two relief measures on the rail, in ms. */
const RAIL_RELIEF_INTERVAL_MS = 300;
/** Glide speed under which the camera stops on the rail, in m/ms. */
const RAIL_MIN_GLIDE_SPEED = 0.002;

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

/** Where the camera stands on the rail, and how it faces. */
interface RailView {
    distance: number;
    bearing: number;
    pitch: number;
}

/**
 * Camera of the home map during a hike, shared by the native and web maps:
 * follows the walker while running, frames the whole route on pause, and
 * the route walked once the hike ends. The map reports its moves through
 * `handleMoveStart`, `handleMoveEnd` and `handleZoom`, and applies
 * `zoomRange`.
 *
 * While running, a map can also hand its one-finger drags to `rail`: the
 * camera then slides along the route, as on a rail, to look at the way
 * ahead wherever the walker is, until recentered.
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
    // The map's zoom right now, pinches included.
    const zoomRef = useRef(FOLLOW_ZOOM);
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
    // Development log of the camera's choices.
    const debugStepRef = useRef(0);
    const reliefDebugRef = useRef(
        relief ? "relief: not measured yet" : "no relief",
    );

    // The rail: where the camera heads (null off the rail), where it
    // stands, the speed left once the finger lifts, the running frame.
    const railTargetRef = useRef<number | null>(null);
    const railViewRef = useRef<RailView | null>(null);
    const railSpeedRef = useRef(0);
    const draggingRef = useRef(false);
    const frameRef = useRef<number | null>(null);
    const lastFrameRef = useRef(0);
    const lastRailReliefRef = useRef(0);

    // What the rail reads between renders: its moves run outside them.
    const latestRef = useRef({
        hike,
        controls,
        relief,
        height,
        maxPitch,
        running,
        following,
        onStopFollowing,
    });
    useEffect(() => {
        latestRef.current = {
            hike,
            controls,
            relief,
            height,
            maxPitch,
            running,
            following,
            onStopFollowing,
        };
    });

    const overviewPadding = getTrailFocusPadding(insets, bottomOffset);

    /**
     * Measures the ground around `center`, `ahead` being the route the
     * camera looks along, for the next moves' tilt.
     */
    async function measureRelief(
        center: LngLat,
        view: FollowView,
        ahead: LngLat[],
        offTrail: boolean,
    ) {
        const latest = latestRef.current;
        const ground = latest.relief;
        if (!ground) return;
        // The terrain wasn't there lately: try again a few positions later.
        if (reliefWaitRef.current > 0) {
            reliefWaitRef.current--;
            return;
        }
        const request = ++reliefRequestRef.current;
        // The center's ground first: without it, nothing to compare to.
        const here = await ground.elevationAt(center);
        if (request !== reliefRequestRef.current) return;
        if (here === null) {
            reliefWaitRef.current = RELIEF_RETRY_STEPS;
            reliefDebugRef.current = "relief: no ground height yet";
            return;
        }
        const cameraDistance = getCameraDistance(
            view.zoom,
            center[1],
            latest.height,
        );
        const samples = getReliefSamplePoints(
            center,
            view.bearing,
            ahead,
            offTrail,
            cameraDistance,
            latest.maxPitch,
        );
        const points = [...samples.behind, ...samples.ahead];
        const elevations = await Promise.all(points.map(ground.elevationAt));
        // A newer measure started meanwhile.
        if (request !== reliefRequestRef.current) return;
        const profile = toReliefProfile(
            center,
            view.bearing,
            here,
            points,
            elevations,
        );
        reliefPitchRef.current = getVisiblePitch(
            profile,
            cameraDistance,
            latest.maxPitch,
            ground.exaggeration,
        );
        reliefDebugRef.current = `relief ${profile.length}/${points.length} heights, wants ${reliefPitchRef.current}°`;
    }

    // Before following: a new hike starts afresh, and the effects run in
    // order.
    const frame = useEffectEvent((frameRoute: [number, number][]) => {
        controls.frame(frameRoute, overviewPadding, ROUTE_FRAME_DURATION);
    });
    const resetFollowing = useEffectEvent(() => {
        followZoomRef.current = FOLLOW_ZOOM;
        zoomRef.current = FOLLOW_ZOOM;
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

    const follow = useEffectEvent((entering: boolean) => {
        if (!hike) return;
        const { lngLat, heading: walkerHeading } = hike.position;
        const bearing = getAimBearing(
            lngLat,
            walkerHeading,
            hike.upcomingRoute,
            hike.offTrail,
        );
        const pitch = relief ? reliefPitchRef.current : maxPitch;
        const target: FollowView = {
            bearing,
            pitch,
            zoom: getLookAheadZoom(
                lngLat,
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
        if (__DEV__ && ++debugStepRef.current % DEBUG_EVERY_STEPS === 0) {
            // No coordinates: angles and zooms only.
            console.log(
                `[hike camera] aim ${bearing.toFixed(0)}° (walker ${walkerHeading.toFixed(0)}°, camera ${motion.view.bearing.toFixed(0)}°)` +
                    ` · zoom ${motion.view.zoom.toFixed(2)} → ${target.zoom.toFixed(2)}` +
                    ` · pitch ${motion.view.pitch.toFixed(0)}° → ${pitch.toFixed(0)}°` +
                    ` · ${reliefDebugRef.current}`,
            );
        }
        controls.follow(
            getFollowStop(
                lngLat,
                motion.view,
                getFollowPadding(height),
                entering,
            ),
        );
        void measureRelief(
            lngLat,
            motion.view,
            hike.upcomingRoute,
            hike.offTrail,
        );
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

    /**
     * Puts the camera at `distance` on the rail, its bearing and tilt
     * eased `elapsed` ms closer to the route's. True once they got there.
     */
    function moveOnRail(distance: number, elapsed: number): boolean {
        const latest = latestRef.current;
        if (!latest.hike) return true;
        const rail = measureRoute(latest.hike.route);
        const d = clampToRoute(rail, distance);
        const center = pointOnRoute(rail, d);
        const wantedBearing = railBearing(rail, d);
        const wantedPitch = latest.relief
            ? reliefPitchRef.current
            : latest.maxPitch;
        const previous = railViewRef.current;
        const ease = 1 - Math.exp(-elapsed / RAIL_SMOOTHING_MS);
        const turn = previous
            ? turnBetween(previous.bearing, wantedBearing)
            : 0;
        const view: RailView = previous
            ? {
                  distance: d,
                  bearing: (previous.bearing + turn * ease + 360) % 360,
                  pitch: previous.pitch + (wantedPitch - previous.pitch) * ease,
              }
            : { distance: d, bearing: wantedBearing, pitch: wantedPitch };
        railViewRef.current = view;

        const frameView: FollowView = {
            bearing: view.bearing,
            pitch: view.pitch,
            zoom: zoomRef.current,
        };
        latest.controls.follow({
            ...getFollowStop(
                center,
                frameView,
                getFollowPadding(latest.height),
                false,
            ),
            // Each frame lands at once: the frames make the motion.
            duration: 0,
        });

        const now = Date.now();
        if (now - lastRailReliefRef.current > RAIL_RELIEF_INTERVAL_MS) {
            lastRailReliefRef.current = now;
            void measureRelief(center, frameView, routeFrom(rail, d), false);
        }
        return (
            Math.abs(turn * (1 - ease)) < 0.5 &&
            Math.abs(wantedPitch - view.pitch) < 0.5
        );
    }

    function railFrame(now: number) {
        frameRef.current = null;
        const target = railTargetRef.current;
        if (target === null) return;
        const elapsed = lastFrameRef.current
            ? Math.min(64, now - lastFrameRef.current)
            : 16;
        lastFrameRef.current = now;

        // The finger lifted: glide on, slowing down.
        let distance = target;
        const latest = latestRef.current;
        if (!draggingRef.current && railSpeedRef.current !== 0 && latest.hike) {
            const rail = measureRoute(latest.hike.route);
            distance = clampToRoute(
                rail,
                target + railSpeedRef.current * elapsed,
            );
            railTargetRef.current = distance;
            railSpeedRef.current *= 0.5 ** (elapsed / RAIL_GLIDE_HALF_LIFE_MS);
            const stuck = distance === 0 || distance === rail.length;
            if (
                Math.abs(railSpeedRef.current) < RAIL_MIN_GLIDE_SPEED ||
                stuck
            ) {
                railSpeedRef.current = 0;
            }
        }
        const settled = moveOnRail(distance, elapsed);
        if (draggingRef.current || railSpeedRef.current !== 0 || !settled) {
            scheduleRailFrame();
        } else {
            lastFrameRef.current = 0;
        }
    }

    function scheduleRailFrame() {
        if (frameRef.current === null) {
            frameRef.current = requestAnimationFrame(railFrame);
        }
    }

    function leaveRail() {
        if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
        lastFrameRef.current = 0;
        railTargetRef.current = null;
        railViewRef.current = null;
        railSpeedRef.current = 0;
        draggingRef.current = false;
    }

    // Back on the walker (recentered, paused, over): off the rail.
    useEffect(() => {
        if (following || !running) leaveRail();
    }, [following, running]);
    useEffect(() => () => leaveRail(), []);

    /** Meters along the rail for `points` dragged down the screen. */
    function railMeters(points: number): number {
        const latest = latestRef.current;
        const center = latest.hike?.position.lngLat ?? [0, 0];
        const pitch = railViewRef.current?.pitch ?? latest.maxPitch;
        return dragToRailMeters(points, zoomRef.current, center[1], pitch);
    }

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
        /** The rail takes the map's drags while the hike runs. */
        railEnabled: running,
        /** A move starts: by hand, it stops following the walker. */
        handleMoveStart(userInteraction: boolean) {
            if (userInteraction && following) {
                if (__DEV__) {
                    console.log("[hike camera] a gesture stopped following");
                }
                onStopFollowing?.();
            }
        },
        /** A move ended: a zoom chosen by hand while running is kept. */
        handleMoveEnd(zoom: number, userInteraction: boolean) {
            if (running && userInteraction) {
                followZoomRef.current = clampFollowZoom(zoom);
            }
        },
        /** The map's zoom changed, by a pinch or a camera move. */
        handleZoom(zoom: number) {
            zoomRef.current = zoom;
        },
        /**
         * One-finger drags of the map while the hike runs: the camera
         * slides along the route. Reads refs only, so a gesture handler
         * created once can keep them.
         */
        rail: {
            /** A drag starts: false when the rail doesn't take it. */
            start(): boolean {
                const latest = latestRef.current;
                if (!latest.running || !latest.hike) return false;
                if (latest.following) latest.onStopFollowing?.();
                if (railTargetRef.current === null) {
                    // Gets on the rail where the walker is.
                    railTargetRef.current = walkerRailDistance(
                        measureRoute(latest.hike.route),
                        latest.hike.upcomingRoute,
                    );
                    const motion = motionRef.current?.view;
                    railViewRef.current = motion
                        ? {
                              distance: railTargetRef.current,
                              bearing: motion.bearing,
                              pitch: motion.pitch,
                          }
                        : null;
                }
                draggingRef.current = true;
                railSpeedRef.current = 0;
                scheduleRailFrame();
                return true;
            },
            /** The finger moved `dy` points down the screen. */
            move(dy: number) {
                const latest = latestRef.current;
                if (railTargetRef.current === null || !latest.hike) return;
                railTargetRef.current = clampToRoute(
                    measureRoute(latest.hike.route),
                    railTargetRef.current + railMeters(dy),
                );
                scheduleRailFrame();
            },
            /** The finger lifted at `vy` points per ms down the screen. */
            end(vy: number) {
                draggingRef.current = false;
                railSpeedRef.current = railMeters(vy);
                scheduleRailFrame();
            },
        },
    };
}
