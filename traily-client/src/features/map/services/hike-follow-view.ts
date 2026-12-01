/**
 * Where the camera looks while following the walker or riding the hike
 * rail (see `hike-rail`): facing the route a little ahead, so it turns
 * before the walker does; zoomed so the route ahead stays on screen; tilted so the
 * relief hides neither the walker nor the way on. Pure functions: the hike
 * camera keeps the state and smooths the moves between two positions.
 */

type LngLat = [number, number];

const METERS_PER_DEGREE = 111_320;
const EARTH_CIRCUMFERENCE_M = 40_075_016.686;
/** Size of a map tile in screen points, on MapLibre and Mapbox alike. */
const TILE_SIZE = 512;
/**
 * Vertical field of view of both engines (36.87°): the focal length is
 * 1.5 times the map's height.
 */
const FOCAL_PER_HEIGHT = 1.5;

/** Route ahead the camera keeps on screen, in meters. */
export const LOOK_AHEAD_M = 250;
/** The camera faces the route this far ahead of the walker, in meters. */
export const AIM_AHEAD_M = 40;
/**
 * Lowest zoom the camera pulls back to on its own to show the route ahead;
 * further out, the path itself gets hard to read.
 */
export const AUTO_MIN_ZOOM = 15.5;
/**
 * Lowest zoom the camera pulls back to on its own off the trail, to keep
 * the way back on screen: the route still reads, a kilometer or so away.
 */
export const OFF_TRAIL_MIN_ZOOM = 14;

/**
 * Screen room the route ahead may use, as shares of the map's height (the
 * walker sits at 70 % of it) and width: clear of the status card at the
 * top, the hike buttons at the bottom and the screen edges.
 */
const ROOM_ABOVE_SHARE = 0.5;
const ROOM_BELOW_SHARE = 0.12;
const ROOM_SIDE_SHARE = 0.4;

/** Lowest tilt the relief brings the camera to, in degrees. */
export const RELIEF_MIN_PITCH = 35;
/**
 * Route ahead the camera must see over the relief, in meters: past a ridge
 * this close, it looks down from higher up to show the way on.
 */
export const RELIEF_VISIBLE_AHEAD_M = 160;
/** Meters the line of sight keeps above the ground it passes over. */
const RELIEF_SIGHT_MARGIN_M = 2;
/** Distances along the route ahead where the ground is measured. */
const RELIEF_AHEAD_DISTANCES_M = [20, 40, 60, 90, 120, 160, 220];
/**
 * Where the ground is measured behind, under the camera: shares of its
 * distance back at the steepest tilt.
 */
const RELIEF_BEHIND_SHARES = [0.2, 0.4, 0.6, 0.8, 1];

/** Steps of the camera between two positions (one second apart). */
const MAX_TURN_PER_STEP = 30;
const MIN_TURN = 3;
/**
 * Spring moving the zoom and tilt, a little under critical damping so it
 * lands within about 10 positions instead of creeping in; the overshoot is
 * cut on the goal.
 */
const SPRING_STIFFNESS = 0.15;
const SPRING_DAMPING = 2 * 0.65 * Math.sqrt(SPRING_STIFFNESS);
/** Speed caps, per position, and how fast the speed may grow. */
const MAX_ZOOM_SPEED = 0.3;
const MAX_ZOOM_ACCELERATION = 0.1;
const MAX_PITCH_SPEED = 3;
const MAX_PITCH_ACCELERATION = 1;
/** Smaller changes of the wanted zoom or tilt leave the camera still. */
const MIN_ZOOM_GOAL_CHANGE = 0.25;
const MIN_PITCH_GOAL_CHANGE = 2;

/** Camera framing while following: where it faces, how close and tilted. */
export interface FollowView {
    bearing: number;
    zoom: number;
    pitch: number;
}

/** Map size in screen points. */
export interface ViewSize {
    width: number;
    height: number;
}

/**
 * A ground point as the camera sees it, in meters: how far along its
 * bearing from the center (negative behind), and how much higher.
 */
export interface ReliefSample {
    forward: number;
    rise: number;
}

/** `[east, north]` meters from `origin`, on a flat frame around it. */
function toMeters(origin: LngLat, [lng, lat]: LngLat): [number, number] {
    const metersPerDegreeLng =
        METERS_PER_DEGREE * Math.cos((origin[1] * Math.PI) / 180);
    return [
        (lng - origin[0]) * metersPerDegreeLng,
        (lat - origin[1]) * METERS_PER_DEGREE,
    ];
}

function bearingOf([east, north]: [number, number]): number {
    return ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
}

/** Signed turn from bearing `a` to `b`, -180 to 180. */
export function turnBetween(a: number, b: number): number {
    return ((((b - a) % 360) + 540) % 360) - 180;
}

/**
 * Points of `line` up to `distance` meters along it, the last one cut to
 * land exactly there.
 */
export function lineUpTo(line: LngLat[], distance: number): LngLat[] {
    if (line.length === 0) return [];
    const points: LngLat[] = [line[0]];
    let walked = 0;
    for (let i = 1; i < line.length; i++) {
        const [east, north] = toMeters(line[i - 1], line[i]);
        const step = Math.hypot(east, north);
        if (walked + step >= distance) {
            const t = step > 0 ? (distance - walked) / step : 0;
            const [lng0, lat0] = line[i - 1];
            const [lng1, lat1] = line[i];
            points.push([lng0 + (lng1 - lng0) * t, lat0 + (lat1 - lat0) * t]);
            return points;
        }
        walked += step;
        points.push(line[i]);
    }
    return points;
}

/** Point `distance` meters along `line`, its end if shorter. */
export function pointAlong(line: LngLat[], distance: number): LngLat | null {
    const points = lineUpTo(line, distance);
    return points.length > 0 ? points[points.length - 1] : null;
}

/**
 * Bearing the camera faces: towards the route `AIM_AHEAD_M` ahead, so it
 * turns with the path before the walker does. The walker's own heading
 * when off the trail or near the route's end.
 */
export function getAimBearing(
    position: LngLat,
    heading: number,
    upcomingRoute: LngLat[],
    offTrail: boolean,
): number {
    if (offTrail) return heading;
    const aim = pointAlong(upcomingRoute, AIM_AHEAD_M);
    if (!aim) return heading;
    const offset = toMeters(position, aim);
    // Too close to tell a direction: the end of the route.
    if (Math.hypot(...offset) < AIM_AHEAD_M / 4) return heading;
    return bearingOf(offset);
}

/** Ground meters per screen point at the walker, flat camera. */
export function metersPerPoint(zoom: number, latitude: number): number {
    return (
        (EARTH_CIRCUMFERENCE_M * Math.cos((latitude * Math.PI) / 180)) /
        (TILE_SIZE * 2 ** zoom)
    );
}

function zoomForMetersPerPoint(mpp: number, latitude: number): number {
    return Math.log2(
        (EARTH_CIRCUMFERENCE_M * Math.cos((latitude * Math.PI) / 180)) /
            (TILE_SIZE * mpp),
    );
}

/**
 * Closest zoom keeping `points` on screen with the camera over `position`,
 * facing `bearing` and tilted by `pitch`. Pinhole camera: a ground point
 * `forward` meters ahead and `side` meters aside lands at
 * `(side, forward·cos p) · f / (d + forward·sin p)` from the walker on
 * screen, `d` being the camera's distance to the walker and `f` its focal
 * length. Each point bounds `d` from below; the zoom follows from `d`.
 * Infinity when nothing constrains it.
 */
export function getFitZoom(
    position: LngLat,
    points: LngLat[],
    bearing: number,
    pitch: number,
    size: ViewSize,
): number {
    const focal = FOCAL_PER_HEIGHT * size.height;
    const above = ROOM_ABOVE_SHARE * size.height;
    const below = ROOM_BELOW_SHARE * size.height;
    const side = ROOM_SIDE_SHARE * size.width;
    const p = (pitch * Math.PI) / 180;
    const b = (bearing * Math.PI) / 180;
    const sin = Math.sin(p);
    const cos = Math.cos(p);

    // Camera distance to the walker, in meters.
    let minDistance = 0;
    for (const point of points) {
        const [east, north] = toMeters(position, point);
        const forward = east * Math.sin(b) + north * Math.cos(b);
        const aside = Math.abs(east * Math.cos(b) - north * Math.sin(b));
        // Across: |aside|·f / (d + forward·sin p) ≤ side.
        minDistance = Math.max(
            minDistance,
            (aside * focal) / side - forward * sin,
        );
        if (forward > 0) {
            // Ahead: forward·cos p·f / (d + forward·sin p) ≤ above.
            minDistance = Math.max(
                minDistance,
                (forward * (cos * focal - above * sin)) / above,
            );
        } else if (forward < 0) {
            // Behind: |forward|·cos p·f / (d + forward·sin p) ≤ below, and
            // in front of the camera.
            minDistance = Math.max(
                minDistance,
                (-forward * (cos * focal + below * sin)) / below,
            );
        }
    }
    if (minDistance <= 0) return Infinity;
    return zoomForMetersPerPoint(minDistance / focal, position[1]);
}

/**
 * Zoom showing the route ahead: the walker's chosen zoom when it already
 * does, pulled back otherwise (a bend, a hairpin), down to `AUTO_MIN_ZOOM`.
 * Off the trail, `rejoin` (the point to head back to) is kept on screen
 * instead, down to `OFF_TRAIL_MIN_ZOOM`.
 */
export function getLookAheadZoom(
    position: LngLat,
    upcomingRoute: LngLat[],
    rejoin: LngLat | null,
    bearing: number,
    pitch: number,
    size: ViewSize,
    preferredZoom: number,
): number {
    if (rejoin) {
        const fit = getFitZoom(position, [rejoin], bearing, pitch, size);
        return Math.min(preferredZoom, Math.max(OFF_TRAIL_MIN_ZOOM, fit));
    }
    if (upcomingRoute.length < 2) return preferredZoom;
    const ahead = lineUpTo(upcomingRoute, LOOK_AHEAD_M);
    const fit = getFitZoom(position, ahead, bearing, pitch, size);
    return Math.min(preferredZoom, Math.max(AUTO_MIN_ZOOM, fit));
}

/** Point `distance` meters from `origin` along `bearing`. */
function pointToward(
    origin: LngLat,
    bearing: number,
    distance: number,
): LngLat {
    const b = (bearing * Math.PI) / 180;
    const metersPerDegreeLng =
        METERS_PER_DEGREE * Math.cos((origin[1] * Math.PI) / 180);
    return [
        origin[0] + (distance * Math.sin(b)) / metersPerDegreeLng,
        origin[1] + (distance * Math.cos(b)) / METERS_PER_DEGREE,
    ];
}

/**
 * Where `point` shows on screen from the camera's center (its focus), in
 * points, right and down, the camera framed by `view` on a map
 * `height` points high. Pinhole camera over flat ground, as in
 * `getFitZoom`. Null behind the camera.
 */
export function getScreenOffset(
    center: LngLat,
    point: LngLat,
    view: FollowView,
    height: number,
): [number, number] | null {
    const [east, north] = toMeters(center, point);
    const b = (view.bearing * Math.PI) / 180;
    const p = (view.pitch * Math.PI) / 180;
    const forward = east * Math.sin(b) + north * Math.cos(b);
    const aside = east * Math.cos(b) - north * Math.sin(b);
    const focal = FOCAL_PER_HEIGHT * height;
    const depth =
        getCameraDistance(view.zoom, center[1], height) + forward * Math.sin(p);
    if (depth <= 0) return null;
    return [(aside * focal) / depth, (-forward * Math.cos(p) * focal) / depth];
}

/** Camera's distance to the point it centers, in meters. */
export function getCameraDistance(
    zoom: number,
    latitude: number,
    height: number,
): number {
    return FOCAL_PER_HEIGHT * height * metersPerPoint(zoom, latitude);
}

/**
 * Ground points whose height tells whether the camera sees the way ahead:
 * - `behind`: straight back from `center`, under the camera, up to where
 *   it stands at the steepest tilt (`cameraDistance` away);
 * - `ahead`: along the route ahead, or straight along `bearing` off the
 *   trail.
 */
export function getReliefSamplePoints(
    center: LngLat,
    bearing: number,
    upcomingRoute: LngLat[],
    offTrail: boolean,
    cameraDistance: number,
    maxPitch: number,
): { behind: LngLat[]; ahead: LngLat[] } {
    const back = cameraDistance * Math.sin((maxPitch * Math.PI) / 180);
    const behind = RELIEF_BEHIND_SHARES.map((share) =>
        pointToward(center, bearing + 180, back * share),
    );
    const ahead =
        !offTrail && upcomingRoute.length >= 2
            ? RELIEF_AHEAD_DISTANCES_M.map(
                  (distance) => pointAlong(upcomingRoute, distance) ?? center,
              )
            : RELIEF_AHEAD_DISTANCES_M.map((distance) =>
                  pointToward(center, bearing, distance),
              );
    return { behind, ahead };
}

/**
 * The ground as the camera sees it: each point's distance along `bearing`
 * from `center` (negative behind) and its height against `center`'s.
 * Heights the map couldn't give are left out.
 */
export function toReliefProfile(
    center: LngLat,
    bearing: number,
    centerElevation: number,
    points: LngLat[],
    elevations: (number | null)[],
): ReliefSample[] {
    const b = (bearing * Math.PI) / 180;
    const samples: ReliefSample[] = [];
    points.forEach((point, i) => {
        const elevation = elevations[i];
        if (elevation === null || elevation === undefined) return;
        const [east, north] = toMeters(center, point);
        samples.push({
            forward: east * Math.sin(b) + north * Math.cos(b),
            rise: elevation - centerElevation,
        });
    });
    return samples;
}

/**
 * Whether the camera, `cameraDistance` from the center and tilted by
 * `pitch`, sees `target` over the ground of `profile`: in the vertical
 * plane of the camera's bearing, no ground point between them rises above
 * the line of sight (less `RELIEF_SIGHT_MARGIN_M`). The terrain's
 * `exaggeration` raises the heights on screen, the camera's too.
 */
function seesOver(
    target: ReliefSample,
    profile: ReliefSample[],
    cameraDistance: number,
    pitch: number,
    exaggeration: number,
): boolean {
    const p = (pitch * Math.PI) / 180;
    const cameraForward = -cameraDistance * Math.sin(p);
    const cameraHeight = cameraDistance * Math.cos(p);
    const targetHeight = target.rise * exaggeration;
    return profile.every(({ forward, rise }) => {
        if (forward <= cameraForward || forward >= target.forward) return true;
        const t = (forward - cameraForward) / (target.forward - cameraForward);
        const sight = cameraHeight + (targetHeight - cameraHeight) * t;
        return rise * exaggeration + RELIEF_SIGHT_MARGIN_M < sight;
    });
}

/**
 * Steepest tilt, up to `maxPitch`, from which the camera sees the walker
 * and the route ahead over the relief: a ridge the trail leads to, a
 * descent dropping out of sight, a slope rising behind the camera all
 * bring it to look further down, from higher up. `RELIEF_MIN_PITCH` when
 * nothing does.
 */
export function getVisiblePitch(
    profile: ReliefSample[],
    cameraDistance: number,
    maxPitch: number,
    exaggeration = 1,
): number {
    const targets: ReliefSample[] = [
        { forward: 0, rise: 0 },
        ...profile.filter(
            ({ forward }) => forward > 0 && forward <= RELIEF_VISIBLE_AHEAD_M,
        ),
    ];
    for (let pitch = maxPitch; pitch > RELIEF_MIN_PITCH; pitch -= 1) {
        const visible = targets.every((target) =>
            seesOver(target, profile, cameraDistance, pitch, exaggeration),
        );
        if (visible) return pitch;
    }
    return RELIEF_MIN_PITCH;
}

/**
 * Framing while following, with how fast the zoom and tilt move: they glide
 * from one position to the next instead of starting and stopping.
 */
export interface FollowMotion {
    view: FollowView;
    /**
     * Zoom and tilt headed for: kept until the wanted ones move enough, so
     * the small changes of each position don't keep the camera moving.
     */
    zoomGoal: number;
    pitchGoal: number;
    /** Change per position (one second). */
    zoomSpeed: number;
    pitchSpeed: number;
}

/** Motion standing still on `view`: entering, the camera jumps to it. */
export function startFollowMotion(view: FollowView): FollowMotion {
    return {
        view,
        zoomGoal: view.zoom,
        pitchGoal: view.pitch,
        zoomSpeed: 0,
        pitchSpeed: 0,
    };
}

function clamp(value: number, limit: number): number {
    return Math.max(-limit, Math.min(limit, value));
}

/**
 * One position of a damped spring pulling `value` to `goal`: it speeds up
 * gently, then slows down to land on the goal without bouncing, the speed
 * carried on from one position to the next.
 */
function springStep(
    value: number,
    speed: number,
    goal: number,
    maxSpeed: number,
    maxAcceleration: number,
): [value: number, speed: number] {
    const pull = clamp(
        SPRING_STIFFNESS * (goal - value) - SPRING_DAMPING * speed,
        maxAcceleration,
    );
    const next = clamp(speed + pull, maxSpeed);
    const moved = value + next;
    // Landed, or would pass the goal: stop on it.
    const passed = (goal - value) * (goal - moved) < 0;
    if (passed || (Math.abs(goal - moved) < 0.01 && Math.abs(next) < 0.01)) {
        return [goal, 0];
    }
    return [moved, next];
}

/**
 * Next framing on the way to `target`, one position later. The bearing
 * turns at most `MAX_TURN_PER_STEP` and ignores small changes; zoom and
 * tilt glide on a spring towards goals that only move for real changes.
 * So the camera neither shakes with the GPS noise nor swings at a bend.
 */
export function smoothFollowView(
    current: FollowMotion,
    target: FollowView,
): FollowMotion {
    const { view } = current;
    const turn = turnBetween(view.bearing, target.bearing);
    const bearing =
        Math.abs(turn) < MIN_TURN
            ? view.bearing
            : view.bearing +
              Math.max(-MAX_TURN_PER_STEP, Math.min(MAX_TURN_PER_STEP, turn));

    const zoomGoal =
        Math.abs(target.zoom - current.zoomGoal) >= MIN_ZOOM_GOAL_CHANGE
            ? target.zoom
            : current.zoomGoal;
    const pitchGoal =
        Math.abs(target.pitch - current.pitchGoal) >= MIN_PITCH_GOAL_CHANGE
            ? target.pitch
            : current.pitchGoal;
    const [zoom, zoomSpeed] = springStep(
        view.zoom,
        current.zoomSpeed,
        zoomGoal,
        MAX_ZOOM_SPEED,
        MAX_ZOOM_ACCELERATION,
    );
    const [pitch, pitchSpeed] = springStep(
        view.pitch,
        current.pitchSpeed,
        pitchGoal,
        MAX_PITCH_SPEED,
        MAX_PITCH_ACCELERATION,
    );
    return {
        view: { bearing: (bearing + 360) % 360, zoom, pitch },
        zoomGoal,
        pitchGoal,
        zoomSpeed,
        pitchSpeed,
    };
}
