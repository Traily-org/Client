export type HikeStatus = "idle" | "running" | "paused";

/** `[longitude, latitude]`, the GeoJSON and MapLibre order. */
export type LngLat = [number, number];

/** A position given by the GPS, or by the simulator in development. */
export interface LocationFix {
    lngLat: LngLat;
    /** Radius the real position lies within, in meters. */
    accuracyM: number;
    /** When the position was taken, in ms. */
    timestamp: number;
    /** Altitude as the phone gives it, in meters, null when unknown. */
    altitudeM?: number | null;
    /** Speed measured by the GPS, in m/s, null when unknown. */
    speedMps?: number | null;
}

/** What the GPS told about the hike so far (see hike-tracking). */
export interface HikeTracking {
    /** The walker's own track: every fix kept, start first. */
    track: LngLat[];
    /** When each point of the track was taken (fix time, ms). */
    trackTimes: number[];
    /**
     * Indexes of the points that start a new stretch of the track, after a
     * pause: the way made meanwhile is neither drawn nor counted.
     */
    segmentStarts: number[];
    /** Last fix kept, to tell a glitch from the next one. */
    lastFix: LocationFix | null;
    /** Length of the track, detours included, in meters. */
    distanceM: number;
    /** How far along the planned route the walker got, in meters. */
    progressM: number;
    /** Length of the planned route, in meters, 0 before the first fix. */
    routeLengthM: number;
    offTrail: boolean;
    /** Distance from the last fix to the planned route, in meters. */
    distanceToRouteM: number;
    /**
     * Off the trail, closest point of the route still ahead (a little GPS
     * noise behind the progress included): where to head back to. Null on
     * the trail.
     */
    rejoinPoint: LngLat | null;
    /** Off the trail, when the walker left it (fix time, ms). */
    offTrailSince: number | null;
    /** Fixes in a row past the threshold to go off or back on the trail. */
    streak: number;
    /** Where to draw the walker, null before the first fix. */
    position: LngLat | null;
    /** Direction of travel, in degrees clockwise from north. */
    heading: number;
    /** Smoothed altitude, in meters, null until a fix gives one. */
    altitudeM: number | null;
    /** Speed of the last fix, in m/s, null when the GPS gives none. */
    speedMps: number | null;
}

/** Trail followed by the hike, picked in the search. */
export interface HikeTrail {
    id: string;
    name: string;
    distanceKm: number;
    elevationGainM: number;
}

/** What stays of a hike once ended, for its summary (TRA-80). */
export interface FinishedHike {
    trail: HikeTrail;
    /** Time walked, pauses excluded. */
    durationMs: number;
    tracking: HikeTracking;
}

export interface HikeSession {
    /** Null until a trail is picked; a hike can't start without one. */
    trail: HikeTrail | null;
    status: HikeStatus;
    /** Time walked before the current running stretch, in ms. */
    elapsedBeforeMs: number;
    /** Start of the current running stretch (epoch ms), null unless running. */
    runningSince: number | null;
    /** What the GPS told since the start. */
    tracking: HikeTracking;
    /**
     * The walker turned off the reminders of a long detour: they stay off
     * until the walker is back on the trail.
     */
    remindersMuted: boolean;
}
