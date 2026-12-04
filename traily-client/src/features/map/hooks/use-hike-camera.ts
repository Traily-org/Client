import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MAP_MIN_ZOOM } from "@/constants/config";

import {
    type CameraPadding,
    clampFollowZoom,
    DEFAULT_HIKE_CAMERA_PACE,
    DEFAULT_MAX_ZOOM,
    FOLLOW_ENTER_DURATION,
    FOLLOW_MAX_ZOOM,
    FOLLOW_MIN_ZOOM,
    FOLLOW_PITCH,
    FOLLOW_ZOOM,
    type FollowStop,
    getFollowPadding,
    getFollowStop,
    type HikeCameraPace,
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
    getScreenOffset,
    getVisiblePitch,
    metersPerPoint,
    smoothFollowView,
    startFollowMotion,
    toReliefProfile,
    turnBetween,
} from "../services/hike-follow-view";
import {
    chase,
    clampToRoute,
    dragToRailMeters,
    magnetOffset,
    type MeasuredRoute,
    measureRoute,
    nearestRailDistance,
    offsetAhead,
    offsetSideways,
    pointOnRoute,
    RAIL_GLIDE_HALF_LIFE_MS,
    RAIL_MAGNET_REACH_PT,
    railBearing,
    routeFrom,
    walkerRailDistance,
} from "../services/hike-rail";
import { createRailFocusStore } from "../services/rail-focus";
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
 * On the rail, time for the camera to cover 63 % of the way to where the
 * finger put it, in ms: it keeps close to the finger, without the jerks
 * of uneven touch events.
 */
const RAIL_FOLLOW_MS = 120;
/** Same for the bearing, slower: it turns with the bends. */
const RAIL_TURN_MS = 500;
/**
 * Same for the tilt: looking further down when the relief hides the way
 * on, and slowly back up once it shows again, so bumps and hollows in a
 * row don't rock the camera.
 */
const RAIL_TILT_DOWN_MS = 800;
const RAIL_TILT_UP_MS = 2000;
/**
 * Same for the gap left when the camera gets on the rail (from the walker
 * or from where it was left free): it closes without a jump.
 */
const RAIL_JOIN_MS = 250;
/** Same for the camera let go near the route, drawn back onto it. */
const RAIL_SNAP_MS = 220;
/** Farthest the camera can be dragged away from the route, in meters. */
const RAIL_MAX_OFFSET_M = 5000;
/** Least time between two relief measures on the rail, in ms. */
const RAIL_RELIEF_INTERVAL_MS = 500;
/**
 * Least change of the tilt the relief asks for, in degrees: smaller ones
 * come and go with each bump, and would rock the camera.
 */
const MIN_RELIEF_PITCH_CHANGE = 3;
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
    /** The camera was dragged off the route's rail, past its magnet. */
    onLeaveRail?: () => void;
    /**
     * Ground point under the camera's focus right now (where the walker
     * sits on screen), to put the camera back on the rail from exactly
     * there. The camera's reported center otherwise.
     */
    focusCoordinate?: () => Promise<LngLat | null>;
    /** Tilt while following on flat ground: the map engine's maximum. */
    maxPitch?: number;
    /**
     * Ground heights of a map with a 3D terrain: the tilt then follows the
     * relief ahead. Without it, the tilt stays at `maxPitch`.
     */
    relief?: HikeCameraRelief;
    /** How often the camera measures the relief and moves on the rail. */
    pace?: HikeCameraPace;
}

export interface HikeCameraRelief {
    /** Ground height at a point, in meters; null while unknown. */
    elevationAt: (lngLat: [number, number]) => Promise<number | null>;
    /** The terrain's exaggeration, which steepens the slopes on screen. */
    exaggeration: number;
}

/**
 * Where the finger puts the camera: `distance` along the route, and
 * `dragged` meters to its right (left when negative), before the magnet.
 */
interface RailTarget {
    distance: number;
    dragged: number;
}

/** Where the map's camera is, and how it faces. */
interface CameraState {
    center: LngLat;
    bearing: number;
    pitch: number;
}

/** The map's camera as it reports it. */
export interface MapCamera {
    center: number[];
    zoom: number;
    heading: number;
    pitch: number;
}

/** Where the camera stands, off the route by `offset`, and how it faces. */
interface RailView {
    distance: number;
    offset: number;
    bearing: number;
    pitch: number;
}

/**
 * Camera of the home map during a hike, shared by the native and web maps:
 * follows the walker while running, frames the whole route on pause, and
 * the route walked once the hike ends. The map reports its moves through
 * `handleMoveStart`, `handleMoveEnd` and `handleCamera`, and applies
 * `zoomRange`.
 *
 * While running, a map can also hand its one-finger drags to `rail`: the
 * camera then moves on the route's magnetic rail, to look at the way ahead
 * wherever the walker is, until recentered. Dragged off it past the
 * magnet, the camera is free: the map takes its drags back
 * (`railEnabled`) until `hike.onRail` turns back on, which puts the
 * camera back on the rail where it is closest.
 */
export function useHikeCamera({
    hike,
    bottomOffset,
    controls,
    onStopFollowing,
    onLeaveRail,
    focusCoordinate,
    maxPitch = FOLLOW_PITCH,
    relief,
    pace = DEFAULT_HIKE_CAMERA_PACE,
}: UseHikeCameraOptions) {
    const insets = useSafeAreaInsets();
    const { width, height } = useWindowDimensions();
    const active = hike !== undefined;
    const paused = hike?.paused === true;
    const running = active && !paused;
    const following = running && hike.following;
    const onRail = hike?.onRail ?? true;
    const [lng, lat] = hike?.position.lngLat ?? [0, 0];
    const heading = hike?.position.heading ?? 0;
    const route = hike?.route;

    // Zoom to follow at: the starting one, then the last one chosen by hand
    // while running, so recentering keeps it.
    const followZoomRef = useRef(FOLLOW_ZOOM);
    // The map's zoom right now, pinches included.
    const zoomRef = useRef(FOLLOW_ZOOM);
    // Where the map's camera is right now, however it got there.
    const cameraStateRef = useRef<CameraState | null>(null);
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
    const railTargetRef = useRef<RailTarget | null>(null);
    const railViewRef = useRef<RailView | null>(null);
    const railSpeedRef = useRef(0);
    const draggingRef = useRef(false);
    const frameRef = useRef<number | null>(null);
    const lastFrameRef = useRef(0);
    const lastRailReliefRef = useRef(0);
    // Dragged off the rail during a drag: the camera follows the finger
    // freely until it lifts, facing the same way.
    const freeTargetRef = useRef<LngLat | null>(null);
    const freeViewRef = useRef<LngLat | null>(null);
    const freeLookRef = useRef({ bearing: 0, pitch: 0 });
    // Dragged past the magnet during the current drag: the map gets its
    // gestures back only once the finger lifts, so the two never move the
    // camera at once.
    const leftRailRef = useRef(false);
    // Gap between where the camera was when it got on the rail and its
    // place on the rail, in degrees, closing over the next frames.
    const joinGapRef = useRef<LngLat>([0, 0]);
    // Last camera move sent to the map on the rail, and the one held back
    // in between, sent when the camera comes to rest.
    const sentRef = useRef<{ at: number; stop: FollowStop } | null>(null);
    const heldStopRef = useRef<FollowStop | null>(null);
    // Where the point of the route the camera looks at on the rail shows,
    // for the map to mark: published at each rail frame.
    const [railFocus] = useState(createRailFocusStore);

    // What the rail reads between renders: its moves run outside them.
    const latestRef = useRef({
        hike,
        controls,
        relief,
        height,
        maxPitch,
        pace,
        running,
        following,
        onStopFollowing,
        onLeaveRail,
    });
    useEffect(() => {
        latestRef.current = {
            hike,
            controls,
            relief,
            height,
            maxPitch,
            pace,
            running,
            following,
            onStopFollowing,
            onLeaveRail,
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
        const wanted = getVisiblePitch(
            profile,
            cameraDistance,
            latest.maxPitch,
            ground.exaggeration,
        );
        if (
            Math.abs(wanted - reliefPitchRef.current) >= MIN_RELIEF_PITCH_CHANGE
        ) {
            reliefPitchRef.current = wanted;
        }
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
    // Paused: the whole route, north up and flat.
    const framePaused = useEffectEvent(() => {
        if (route) frame(route);
    });
    useEffect(() => {
        if (paused) framePaused();
    }, [paused]);

    const follow = useEffectEvent((entering: boolean) => {
        if (!hike) return;
        const { lngLat, heading: walkerHeading } = hike.position;
        const bearing =
            hike.orientation === "north"
                ? 0
                : getAimBearing(
                      lngLat,
                      walkerHeading,
                      hike.upcomingRoute,
                      hike.offTrail,
                  );
        // The max may drop meanwhile (battery saver): the relief's tilt
        // stays under it.
        const pitch = relief
            ? Math.min(maxPitch, reliefPitchRef.current)
            : maxPitch;
        const target: FollowView = {
            bearing,
            pitch,
            zoom: getLookAheadZoom(
                lngLat,
                hike.upcomingRoute,
                hike.rejoin,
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
                    ` · ${relief ? reliefDebugRef.current : "no relief"}`,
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
    // Another orientation turns the map at once, as when the follow starts,
    // rather than step by step with the walk.
    const orientation = hike?.orientation ?? "heading";
    const reorient = useEffectEvent(() => {
        if (following) follow(true);
    });
    const lastOrientationRef = useRef(orientation);
    useEffect(() => {
        if (orientation === lastOrientationRef.current) return;
        lastOrientationRef.current = orientation;
        reorient();
    }, [orientation]);

    /** Bearing on the rail: along the route, or north up. */
    function railFacing(rail: MeasuredRoute, distance: number): number {
        return latestRef.current.hike?.orientation === "north"
            ? 0
            : railBearing(rail, distance);
    }

    /** Meters the route's magnet reaches on each side, at the zoom now. */
    function magnetReach(): number {
        const latitude = latestRef.current.hike?.position.lngLat[1] ?? 0;
        return RAIL_MAGNET_REACH_PT * metersPerPoint(zoomRef.current, latitude);
    }

    /**
     * Sends the camera move of a rail frame to the map: at most every
     * `pace.railSendMs`, and not when it didn't move. A move held
     * back goes with `flushRailCamera`.
     */
    function sendRailCamera(center: LngLat, view: FollowView) {
        const latest = latestRef.current;
        const stop: FollowStop = {
            ...getFollowStop(
                center,
                view,
                getFollowPadding(latest.height),
                false,
            ),
            // The map keeps its zoom: a pinch may be changing it.
            zoom: undefined,
            duration: latest.pace.railGlideMs,
            easing: "linear",
        };
        const sent = sentRef.current;
        const now = Date.now();
        if (sent) {
            const still =
                Math.abs(sent.stop.center[0] - center[0]) < 1e-8 &&
                Math.abs(sent.stop.center[1] - center[1]) < 1e-8 &&
                Math.abs(turnBetween(sent.stop.bearing, view.bearing)) < 0.05 &&
                Math.abs(sent.stop.pitch - view.pitch) < 0.05;
            if (still) {
                heldStopRef.current = null;
                return;
            }
            if (now - sent.at < latest.pace.railSendMs) {
                heldStopRef.current = stop;
                return;
            }
        }
        heldStopRef.current = null;
        sentRef.current = { at: now, stop };
        latest.controls.follow(stop);
    }

    /** Sends the last move held back: the camera comes to rest there. */
    function flushRailCamera() {
        const held = heldStopRef.current;
        if (!held) return;
        heldStopRef.current = null;
        sentRef.current = { at: Date.now(), stop: held };
        latestRef.current.controls.follow(held);
    }

    /**
     * Moves the camera `elapsed` ms closer to where the finger put it on
     * the rail, facing along the route, tilted over its relief. True once
     * it got there.
     */
    function moveOnRail(elapsed: number): boolean {
        const latest = latestRef.current;
        const target = railTargetRef.current;
        if (!latest.hike || !target) return true;
        const rail = measureRoute(latest.hike.route);
        const wantedOffset = magnetOffset(target.dragged, magnetReach());
        const wantedPitch = latest.relief
            ? Math.min(latest.maxPitch, reliefPitchRef.current)
            : latest.maxPitch;
        const previous: RailView = railViewRef.current ?? {
            distance: target.distance,
            offset: wantedOffset,
            bearing: railFacing(rail, target.distance),
            pitch: wantedPitch,
        };

        const distance = chase(
            previous.distance,
            target.distance,
            elapsed,
            RAIL_FOLLOW_MS,
        );
        const offset = chase(
            previous.offset,
            wantedOffset,
            elapsed,
            RAIL_FOLLOW_MS,
        );
        const wantedBearing = railFacing(rail, distance);
        const turn = turnBetween(previous.bearing, wantedBearing);
        const view: RailView = {
            distance,
            offset,
            bearing:
                (previous.bearing +
                    chase(0, turn, elapsed, RAIL_TURN_MS) +
                    360) %
                360,
            pitch: chase(
                previous.pitch,
                wantedPitch,
                elapsed,
                wantedPitch < previous.pitch
                    ? RAIL_TILT_DOWN_MS
                    : RAIL_TILT_UP_MS,
            ),
        };
        railViewRef.current = view;

        const focus = pointOnRoute(rail, distance);
        const onRoute = offsetSideways(focus, view.bearing, offset);
        const [gapLng, gapLat] = joinGapRef.current;
        const gap: LngLat = [
            chase(gapLng, 0, elapsed, RAIL_JOIN_MS),
            chase(gapLat, 0, elapsed, RAIL_JOIN_MS),
        ];
        joinGapRef.current = gap;
        const center: LngLat = [onRoute[0] + gap[0], onRoute[1] + gap[1]];
        const frameView: FollowView = {
            bearing: view.bearing,
            pitch: view.pitch,
            zoom: zoomRef.current,
        };
        sendRailCamera(center, frameView);
        // The map keeps the center on the focus: the route's point shows
        // there, or aside while the magnet or the join draw the camera off.
        const shown = getScreenOffset(center, focus, frameView, latest.height);
        railFocus.set(shown ? { dx: shown[0], dy: shown[1] } : null);

        const now = Date.now();
        if (now - lastRailReliefRef.current > RAIL_RELIEF_INTERVAL_MS) {
            lastRailReliefRef.current = now;
            void measureRelief(
                center,
                frameView,
                routeFrom(rail, distance),
                false,
            );
        }
        return (
            Math.abs(gap[0]) < 1e-7 &&
            Math.abs(gap[1]) < 1e-7 &&
            Math.abs(target.distance - distance) < 0.05 &&
            Math.abs(wantedOffset - offset) < 0.05 &&
            Math.abs(turnBetween(view.bearing, wantedBearing)) < 0.3 &&
            Math.abs(wantedPitch - view.pitch) < 0.3
        );
    }

    /**
     * Moves the camera `elapsed` ms closer to where the finger put it off
     * the rail. True once it got there.
     */
    function moveFree(elapsed: number): boolean {
        const target = freeTargetRef.current;
        if (!target) return true;
        const previous = freeViewRef.current ?? target;
        const center: LngLat = [
            chase(previous[0], target[0], elapsed, RAIL_FOLLOW_MS),
            chase(previous[1], target[1], elapsed, RAIL_FOLLOW_MS),
        ];
        freeViewRef.current = center;
        sendRailCamera(center, {
            ...freeLookRef.current,
            zoom: zoomRef.current,
        });
        railFocus.set(null);
        return (
            Math.abs(target[0] - center[0]) < 1e-7 &&
            Math.abs(target[1] - center[1]) < 1e-7
        );
    }

    /**
     * Moves the camera one frame on the rail, or off it during a drag.
     * True while it has further to go.
     */
    function railFrame(now: number): boolean {
        const elapsed = lastFrameRef.current
            ? Math.min(64, now - lastFrameRef.current)
            : 16;
        lastFrameRef.current = now;

        // Off the rail: until the finger lifts and the camera lands, then
        // the map takes the drags back.
        if (freeTargetRef.current) {
            const landed = moveFree(elapsed);
            if (draggingRef.current || !landed) return true;
            flushRailCamera();
            freeTargetRef.current = null;
            freeViewRef.current = null;
            lastFrameRef.current = 0;
            return false;
        }

        const target = railTargetRef.current;
        const latest = latestRef.current;
        if (target === null || !latest.hike) {
            lastFrameRef.current = 0;
            return false;
        }

        let { distance, dragged } = target;
        let springing = false;
        if (!draggingRef.current) {
            // The finger lifted: glide on along the route, slowing down.
            if (railSpeedRef.current !== 0) {
                const rail = measureRoute(latest.hike.route);
                distance = clampToRoute(
                    rail,
                    distance + railSpeedRef.current * elapsed,
                );
                railSpeedRef.current *=
                    0.5 ** (elapsed / RAIL_GLIDE_HALF_LIFE_MS);
                const stuck = distance === 0 || distance === rail.length;
                if (
                    Math.abs(railSpeedRef.current) < RAIL_MIN_GLIDE_SPEED ||
                    stuck
                ) {
                    railSpeedRef.current = 0;
                }
            }
            // Let go near the route: its magnet draws the camera back on.
            if (dragged !== 0 && Math.abs(dragged) < magnetReach()) {
                dragged = chase(dragged, 0, elapsed, RAIL_SNAP_MS);
                if (Math.abs(dragged) < 0.05) dragged = 0;
                springing = true;
            }
            railTargetRef.current = { distance, dragged };
        }
        const settled = moveOnRail(elapsed);
        if (
            draggingRef.current ||
            railSpeedRef.current !== 0 ||
            springing ||
            !settled
        ) {
            return true;
        }
        flushRailCamera();
        lastFrameRef.current = 0;
        return false;
    }

    /** Runs the rail's frames until the camera comes to rest. */
    function scheduleRailFrame() {
        if (frameRef.current !== null) return;
        const step = (now: number) => {
            frameRef.current = railFrame(now)
                ? requestAnimationFrame(step)
                : null;
        };
        frameRef.current = requestAnimationFrame(step);
    }

    /**
     * Gets the camera on the rail at `distance`, starting from `from`
     * (where it is now) and facing as it does: the gap closes over the
     * next frames.
     */
    function joinRailFrom(
        rail: ReturnType<typeof measureRoute>,
        distance: number,
        from: LngLat,
        bearing: number,
        pitch: number,
    ) {
        const onRoute = pointOnRoute(rail, distance);
        railTargetRef.current = { distance, dragged: 0 };
        railViewRef.current = { distance, offset: 0, bearing, pitch };
        joinGapRef.current = [from[0] - onRoute[0], from[1] - onRoute[1]];
        railSpeedRef.current = 0;
    }

    function stopRail() {
        if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
        lastFrameRef.current = 0;
        railTargetRef.current = null;
        railViewRef.current = null;
        railSpeedRef.current = 0;
        draggingRef.current = false;
        freeTargetRef.current = null;
        freeViewRef.current = null;
        leftRailRef.current = false;
        joinGapRef.current = [0, 0];
        sentRef.current = null;
        heldStopRef.current = null;
        railFocus.set(null);
    }

    // Back on the walker (recentered, paused, over): off the rail.
    const leaveRail = useEffectEvent(() => stopRail());
    useEffect(() => {
        if (following || !running) leaveRail();
    }, [following, running]);
    useEffect(() => () => leaveRail(), []);

    // Back on the rail by hand: where the route is closest to the camera,
    // which glides onto it.
    const rejoinRail = useEffectEvent(async () => {
        const camera = cameraStateRef.current;
        if (!hike || !camera || !running || following) return;
        const from = (await focusCoordinate?.()) ?? camera.center;
        const latest = latestRef.current;
        if (!latest.hike || !latest.hike.onRail || latest.following) return;
        const rail = measureRoute(latest.hike.route);
        const distance = nearestRailDistance(rail, from);
        joinRailFrom(rail, distance, from, camera.bearing, camera.pitch);
        scheduleRailFrame();
    });
    const wasOnRailRef = useRef(onRail);
    useEffect(() => {
        const was = wasOnRailRef.current;
        wasOnRailRef.current = onRail;
        if (onRail && !was) void rejoinRail();
    }, [onRail]);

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
        /**
         * The rail takes the map's drags while the hike runs, until the
         * camera is dragged off it.
         */
        railEnabled: running && onRail,
        /**
         * Where the point of the route the camera looks at on the rail
         * shows, from the camera's focus, to mark.
         */
        railFocus,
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
        /** The map's camera moved, by a gesture or a camera move. */
        handleCamera({ center, zoom, heading: bearing, pitch }: MapCamera) {
            zoomRef.current = zoom;
            cameraStateRef.current = {
                center: [center[0], center[1]],
                bearing,
                pitch,
            };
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
                if (
                    !latest.running ||
                    !latest.hike ||
                    !latest.hike.onRail ||
                    freeTargetRef.current
                ) {
                    return false;
                }
                if (latest.following) latest.onStopFollowing?.();
                if (railTargetRef.current === null) {
                    // Gets on the rail where the walker is: the camera
                    // leaves them for the route, drawn by its magnet.
                    const rail = measureRoute(latest.hike.route);
                    const distance = walkerRailDistance(
                        rail,
                        latest.hike.upcomingRoute,
                    );
                    const camera = cameraStateRef.current;
                    const motion = motionRef.current?.view;
                    joinRailFrom(
                        rail,
                        distance,
                        latest.hike.position.lngLat,
                        camera?.bearing ?? motion?.bearing ?? 0,
                        camera?.pitch ?? motion?.pitch ?? latest.maxPitch,
                    );
                }
                draggingRef.current = true;
                railSpeedRef.current = 0;
                scheduleRailFrame();
                return true;
            },
            /**
             * The finger moved `dx` points right and `dy` down the screen:
             * down slides forward along the route, sideways moves the
             * camera off it, against its magnet.
             */
            move(dx: number, dy: number) {
                const latest = latestRef.current;
                if (!latest.hike) return;
                const latitude = latest.hike.position.lngLat[1];
                // The map follows the finger: the camera goes the other way.
                const sideways =
                    -dx * metersPerPoint(zoomRef.current, latitude);
                const ahead = railMeters(dy);

                // Already off the rail: free, on the screen's axes.
                const free = freeTargetRef.current;
                if (free) {
                    const { bearing } = freeLookRef.current;
                    freeTargetRef.current = offsetSideways(
                        offsetAhead(free, bearing, ahead),
                        bearing,
                        sideways,
                    );
                    scheduleRailFrame();
                    return;
                }

                const target = railTargetRef.current;
                if (target === null) return;
                const rail = measureRoute(latest.hike.route);
                const next: RailTarget = {
                    distance: clampToRoute(rail, target.distance + ahead),
                    dragged: Math.max(
                        -RAIL_MAX_OFFSET_M,
                        Math.min(RAIL_MAX_OFFSET_M, target.dragged + sideways),
                    ),
                };

                // Past the magnet: off the rail for good, until put back.
                const view = railViewRef.current;
                if (view && Math.abs(next.dragged) > magnetReach()) {
                    freeLookRef.current = {
                        bearing: view.bearing,
                        pitch: view.pitch,
                    };
                    freeViewRef.current = offsetSideways(
                        pointOnRoute(rail, view.distance),
                        view.bearing,
                        view.offset,
                    );
                    freeTargetRef.current = offsetSideways(
                        pointOnRoute(rail, next.distance),
                        view.bearing,
                        next.dragged,
                    );
                    railTargetRef.current = null;
                    railViewRef.current = null;
                    railSpeedRef.current = 0;
                    leftRailRef.current = true;
                    scheduleRailFrame();
                    return;
                }

                railTargetRef.current = next;
                scheduleRailFrame();
            },
            /** The finger lifted at `vy` points per ms down the screen. */
            end(vy: number) {
                draggingRef.current = false;
                if (leftRailRef.current) {
                    leftRailRef.current = false;
                    latestRef.current.onLeaveRail?.();
                }
                // Off the rail, the camera just lands where the finger left
                // it.
                railSpeedRef.current = freeTargetRef.current
                    ? 0
                    : railMeters(vy);
                scheduleRailFrame();
            },
        },
    };
}
