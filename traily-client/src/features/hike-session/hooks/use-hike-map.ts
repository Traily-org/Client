import { useState } from "react";

import {
    type HikeOrientation,
    type MapHike,
    useOfflineTrailMap,
} from "@/features/map";

import { useHikeLocation } from "./use-hike-location";
import { useHikeSession } from "./use-hike-session";
import { useOffTrailFeedback } from "./use-off-trail-feedback";
import { splitTrack } from "../services/hike-tracking";
import { measureLine, pointAtDistance, sliceLine } from "../services/polyline";
import type { LngLat } from "../types";

/**
 * Hike in progress as the home map shows it: the walker, their own track,
 * the part of the planned route behind them, and whether the camera
 * follows them. Following stops when the map is moved by hand and comes
 * back with `recenter`, or each time the hike starts or resumes. Dragging
 * the map moves the camera on the route's rail until dragged off it; it
 * then stays free until `rejoinRail` (or `recenter`). The map turns towards
 * the way ahead or north up (`orientation`), as the compass button sets it
 * (see `pressCompass`); each hike starts towards the way ahead. Feeds the
 * hike with the phone's positions and vibrates when the walker
 * leaves or rejoins the route, and now and then on a long detour. Keeps
 * offers to keep the map along the picked trail for offline use.
 */
export function useHikeMap(route: LngLat[] | undefined) {
    const session = useHikeSession();
    const running = session.status === "running";
    const active = running || session.status === "paused";
    const [following, setFollowing] = useState(true);
    const [onRail, setOnRail] = useState(true);
    const [orientation, setOrientation] = useState<HikeOrientation>("heading");
    // Bumped by the compass outside a running hike: north up.
    const [northRequest, setNorthRequest] = useState(0);
    // Each hike starts towards the way ahead, whatever the last one ended on.
    const [wasActive, setWasActive] = useState(active);
    if (active !== wasActive) {
        setWasActive(active);
        if (active) setOrientation("heading");
    }
    const [wasRunning, setWasRunning] = useState(running);
    if (running !== wasRunning) {
        setWasRunning(running);
        if (running) {
            setFollowing(true);
            setOnRail(true);
        }
    }

    useHikeLocation(session.status, route);
    useOfflineTrailMap(
        session.trail &&
            session.status !== "ended" &&
            route &&
            route.length >= 2
            ? { id: session.trail.id, name: session.trail.name, route }
            : null,
    );
    const tracking = session.tracking;
    useOffTrailFeedback(active ? tracking : null, session.remindersMuted);

    let hike: MapHike | undefined;
    if (active && session.trail && route && route.length >= 2) {
        const line = measureLine(route);
        // Before the first fix: at the start of the route.
        const start = pointAtDistance(line, 0);
        hike = {
            route,
            position: {
                lngLat: tracking.position ?? start.point,
                heading: tracking.position ? tracking.heading : start.heading,
            },
            walkedRoute: sliceLine(line, 0, tracking.progressM),
            upcomingRoute: sliceLine(line, tracking.progressM, line.length),
            offTrail: tracking.offTrail,
            rejoin: tracking.offTrail ? tracking.rejoinPoint : null,
            track: splitTrack(tracking),
            paused: session.status === "paused",
            following,
            onRail,
            orientation,
        };
    }

    const canRecenter = hike !== undefined && running && !following;

    function recenter() {
        setFollowing(true);
        setOnRail(true);
    }
    return {
        hike,
        /** Following stopped while running: show the recenter button. */
        canRecenter,
        /**
         * The camera was dragged off the route's rail: show the button
         * that puts it back on.
         */
        canRejoinRail: canRecenter && !onRail,
        stopFollowing: () => setFollowing(false),
        recenter,
        /**
         * Orientation the compass, always shown, switches: only while the
         * hike runs, null otherwise (it then turns the map north up).
         */
        compassOrientation: hike !== undefined && running ? orientation : null,
        /** Turns the map north up, outside a running hike. */
        northRequest,
        orientation,
        /** Whether the camera follows the walker, for the compass's hint. */
        following,
        /**
         * Compass button, as in Google Maps. While the hike runs and the
         * camera follows, turns the map north up or back towards the way
         * ahead; once the map was moved or turned by hand, follows again in
         * the last orientation. Otherwise, turns the map north up.
         */
        pressCompass: () => {
            if (!(hike !== undefined && running)) {
                setNorthRequest((count) => count + 1);
                return;
            }
            if (!following) {
                recenter();
                return;
            }
            setOrientation((current) =>
                current === "heading" ? "north" : "heading",
            );
        },
        leaveRail: () => setOnRail(false),
        rejoinRail: () => setOnRail(true),
    };
}
