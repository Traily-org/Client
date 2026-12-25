import {
    angleBetween,
    bearingBetween,
    matchOnLine,
    measureLine,
    metersBetween,
} from "./polyline";
import type { HikeTracking, LngLat, LocationFix } from "../types";

/** Fixes less precise than this are left out, in meters. */
export const MAX_ACCURACY_M = 30;
/**
 * Fastest pace a walker can reach, in m/s (15 km/h): a fix further away
 * from the last one is a GPS glitch. A real jump (after a long signal loss)
 * goes through once enough time has passed to reach it at that pace.
 */
export const MAX_SPEED_MPS = 15 / 3.6;
/** Beyond this distance from the route, the walker may be off the trail. */
export const OFF_TRAIL_M = 20;
/** Within this distance, the walker may be back on it. */
export const BACK_ON_TRAIL_M = 12;
/**
 * Fixes in a row needed to go off or back on the trail: one stray fix
 * doesn't flip the state, at the GPS's few meters of noise.
 */
export const OFF_TRAIL_FIXES = 3;
export const BACK_ON_TRAIL_FIXES = 2;
/**
 * Room behind the progress to look for the walker on the route: a little
 * GPS noise backwards, not a whole loop.
 */
const BACKTRACK_M = 50;
/**
 * Room ahead of the progress to look for the walker while on the trail:
 * where a loop closes near its start, its end isn't matched too early. Off
 * the trail, the whole rest of the route counts, to rejoin it anywhere.
 */
const LOOKAHEAD_M = 300;
/** Distance walked needed to tell the direction of travel from the track. */
const HEADING_MIN_M = 8;
/**
 * Move needed before the track gets a new point: beyond the GPS noise, which
 * would otherwise count as distance. In meters, and in share of the fix's
 * accuracy.
 */
export const TRACK_MIN_STEP_M = 5;
const STEP_PER_ACCURACY = 1.5;
/**
 * Below this speed, in m/s, the walker rests: the position still drifts by
 * several meters, so the track waits for a longer move. A very slow climb is
 * recorded all the same, by longer steps.
 */
const REST_SPEED_MPS = 0.3;
const REST_MIN_STEP_M = 20;
const REST_STEP_PER_ACCURACY = 3;

/**
 * Longest time between two fixes for the speeds they measured to tell how far
 * the walker went meanwhile, in seconds.
 */
const SPEED_VALID_S = 10;
/** Way faster than the measured speeds that a walker may have gone. */
const SPEED_MARGIN_MPS = 1;

/**
 * Time over which the altitude is averaged, in seconds: the GPS is several
 * times less precise in height than on the ground, and jumps by meters at
 * rest.
 */
const ALTITUDE_AVERAGE_S = 8;

export const NO_TRACKING: HikeTracking = {
    track: [],
    trackTimes: [],
    segmentStarts: [],
    lastFix: null,
    distanceM: 0,
    progressM: 0,
    routeLengthM: 0,
    offTrail: false,
    distanceToRouteM: 0,
    rejoinPoint: null,
    offTrailSince: null,
    streak: 0,
    position: null,
    heading: 0,
    altitudeM: null,
    speedMps: null,
};

/**
 * Starts a new stretch of the track, when the hike resumes: the next fix is
 * recorded wherever it is, without counting the way made during the pause.
 */
export function startStretch(tracking: HikeTracking): HikeTracking {
    const { track, segmentStarts } = tracking;
    const pending = segmentStarts[segmentStarts.length - 1] === track.length;
    return {
        ...tracking,
        lastFix: null,
        segmentStarts:
            track.length === 0 || pending
                ? segmentStarts
                : [...segmentStarts, track.length],
    };
}

/** The track cut at each pause, without empty stretches. */
export function splitTrack({
    track,
    segmentStarts,
}: Pick<HikeTracking, "track" | "segmentStarts">): LngLat[][] {
    return [0, ...segmentStarts]
        .map((start, i) => track.slice(start, segmentStarts[i]))
        .filter((stretch) => stretch.length > 0);
}

function smoothAltitude(
    current: number | null,
    next: number | null | undefined,
    seconds: number,
): number | null {
    if (next == null) return current;
    if (current === null) return next;
    // By time, not by fix: they come more or less often with the pace.
    const weight = 1 - Math.exp(-seconds / ALTITUDE_AVERAGE_S);
    return current + weight * (next - current);
}

/** Fastest the walker may have gone between two fixes, in m/s. */
function maxSpeed(fix: LocationFix, last: LocationFix, seconds: number) {
    if (fix.speedMps == null || last.speedMps == null) return MAX_SPEED_MPS;
    if (seconds > SPEED_VALID_S) return MAX_SPEED_MPS;
    const measured = Math.max(fix.speedMps, last.speedMps);
    return Math.min(MAX_SPEED_MPS, measured + SPEED_MARGIN_MPS);
}

/** Move needed from the last point of the track to add this fix to it. */
function minStep({ accuracyM, speedMps }: LocationFix): number {
    return speedMps != null && speedMps < REST_SPEED_MPS
        ? Math.max(REST_MIN_STEP_M, REST_STEP_PER_ACCURACY * accuracyM)
        : Math.max(TRACK_MIN_STEP_M, STEP_PER_ACCURACY * accuracyM);
}

/** True when the fix is too imprecise, or too far to have been walked. */
export function isGlitch(fix: LocationFix, last: LocationFix | null): boolean {
    if (fix.accuracyM > MAX_ACCURACY_M) return true;
    if (!last) return false;
    const seconds = (fix.timestamp - last.timestamp) / 1000;
    if (seconds <= 0) return true;
    // The fix's own uncertainty doesn't count as walking.
    const reach = maxSpeed(fix, last, seconds) * seconds + fix.accuracyM;
    return metersBetween(last.lngLat, fix.lngLat) > reach;
}

/**
 * Direction of travel over the last meters of the track, from the point
 * `from` on, if long enough.
 */
function movingHeading(
    track: LngLat[],
    position: LngLat,
    from: number,
): number | null {
    for (let i = track.length - 1; i >= from; i--) {
        if (metersBetween(track[i], position) >= HEADING_MIN_M) {
            return bearingBetween(track[i], position);
        }
    }
    return null;
}

/**
 * Adds a GPS fix to the hike: drops glitches, records the walker's own
 * track, moves the progress along the planned route (never back: a U-turn
 * doesn't undo it, and rejoining further on skips the part left out), and
 * tells when the walker leaves or rejoins the route.
 */
export function addFix(
    tracking: HikeTracking,
    fix: LocationFix,
    route: LngLat[],
): HikeTracking {
    if (isGlitch(fix, tracking.lastFix)) return tracking;
    const line = measureLine(route);
    const from = tracking.progressM - BACKTRACK_M;
    const to = tracking.offTrail ? Infinity : tracking.progressM + LOOKAHEAD_M;
    const match = matchOnLine(line, fix.lngLat, from, to);

    // Hysteresis: stepping past the threshold for a few fixes in a row.
    let offTrail = tracking.offTrail;
    let streak = tracking.streak;
    const crossing = offTrail
        ? match.distance <= BACK_ON_TRAIL_M
        : match.distance > OFF_TRAIL_M;
    streak = crossing ? streak + 1 : 0;
    if (streak >= (offTrail ? BACK_ON_TRAIL_FIXES : OFF_TRAIL_FIXES)) {
        offTrail = !offTrail;
        streak = 0;
    }
    const onRoute = !offTrail && match.distance <= OFF_TRAIL_M;

    const { segmentStarts } = tracking;
    const stretchStart = segmentStarts[segmentStarts.length - 1] ?? 0;
    const moving = movingHeading(tracking.track, fix.lngLat, stretchStart);
    let heading: number;
    if (onRoute) {
        // The route's direction is steadier than the GPS's, turned around
        // when walking it backwards (a blocked path).
        const backwards =
            moving !== null && angleBetween(moving, match.heading) > 90;
        heading = backwards ? (match.heading + 180) % 360 : match.heading;
    } else {
        heading = moving ?? tracking.heading;
    }

    // The track only grows once the walker moved past the GPS noise:
    // adding every fix would count the noise as distance walked.
    // The first point of a stretch is always recorded.
    const lastPoint =
        tracking.track.length > stretchStart
            ? tracking.track[tracking.track.length - 1]
            : undefined;
    const step = lastPoint ? metersBetween(lastPoint, fix.lngLat) : 0;
    const grows = !lastPoint || step >= minStep(fix);

    return {
        track: grows ? [...tracking.track, fix.lngLat] : tracking.track,
        trackTimes: grows
            ? [...tracking.trackTimes, fix.timestamp]
            : tracking.trackTimes,
        segmentStarts,
        lastFix: fix,
        distanceM: tracking.distanceM + (grows ? step : 0),
        progressM: onRoute
            ? Math.max(tracking.progressM, match.along)
            : tracking.progressM,
        routeLengthM: line.length,
        offTrail,
        distanceToRouteM: match.distance,
        // Off the trail, the match spans the whole rest of the route.
        rejoinPoint: offTrail ? match.point : null,
        offTrailSince: offTrail
            ? (tracking.offTrailSince ?? fix.timestamp)
            : null,
        streak,
        // On the route, the walker is drawn on it rather than a few meters
        // aside, where the GPS put them.
        position: onRoute ? match.point : fix.lngLat,
        heading,
        altitudeM: smoothAltitude(
            tracking.altitudeM,
            fix.altitudeM,
            tracking.lastFix
                ? (fix.timestamp - tracking.lastFix.timestamp) / 1000
                : Infinity,
        ),
        speedMps: fix.speedMps ?? null,
    };
}
