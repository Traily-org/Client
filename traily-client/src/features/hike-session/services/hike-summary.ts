import { isUuid } from "@/utils/uuid";

import type { HikeSession, HikeTrail, LngLat } from "../types";
import { splitTrack } from "./hike-tracking";
import { simplifyLine } from "./simplify-track";

/** Longest note the server takes, in characters. */
export const MAX_NOTE_LENGTH = 500;

export type HikeVisibility = "private" | "public";

/** What the walker adds to the hike before saving it. */
export interface HikeReview {
    note: string;
    visibility: HikeVisibility;
}

/** An ended hike, as its summary shows it and as it is sent. */
export interface HikeSummary {
    id: string;
    trail: HikeTrail;
    startedAt: number;
    endedAt: number;
    /** Time walked, pauses excluded. */
    movingTimeMs: number;
    distanceM: number;
    /** Null when the phone gave no altitude. */
    elevationGainM: number | null;
    elevationLossM: number | null;
    /** The walker's track, simplified. Empty without two positions. */
    path: LngLat[];
}

/** Body of `PUT /trail-sessions/{id}` when the hike starts. */
export interface HikeStartBody {
    trail_id?: string;
    started_at: string;
}

/** Body of the same request once the hike is over. */
export interface HikeFinishBody extends HikeStartBody {
    ended_at: string;
    distance_meters: number;
    moving_time_seconds: number;
    elevation_gain_meters?: number;
    elevation_loss_meters?: number;
    path?: { type: "LineString"; coordinates: LngLat[] };
    note?: string;
    visibility: HikeVisibility;
}

/** Null unless the hike just ended. */
export function summarizeHike(session: HikeSession): HikeSummary | null {
    const { id, trail, status, startedAt, endedAt, tracking } = session;
    if (status !== "ended" || !id || !trail) return null;
    if (startedAt === null || endedAt === null) return null;
    // Each stretch on its own, to keep where the pauses were made.
    const path = splitTrack(tracking).flatMap((part) => simplifyLine(part));
    return {
        id,
        trail,
        startedAt,
        endedAt,
        movingTimeMs: session.elapsedBeforeMs,
        distanceM: tracking.distanceM,
        elevationGainM: tracking.elevation.gainM,
        elevationLossM: tracking.elevation.lossM,
        path: path.length >= 2 ? path : [],
    };
}

/** To 10 cm. */
function roundMeters(meters: number): number {
    return Math.round(meters * 10) / 10;
}

/** About 10 cm: more digits would only make the request longer. */
function roundPosition([lng, lat]: LngLat): LngLat {
    return [Number(lng.toFixed(6)), Number(lat.toFixed(6))];
}

export function toStartBody(trail: HikeTrail, startedAt: number) {
    const body: HikeStartBody = {
        started_at: new Date(startedAt).toISOString(),
    };
    // The app's demo trails (until TRA-82) are unknown to the server.
    if (isUuid(trail.id)) body.trail_id = trail.id;
    return body;
}

export function toFinishBody(
    hike: HikeSummary,
    { note, visibility }: HikeReview,
): HikeFinishBody {
    return {
        ...toStartBody(hike.trail, hike.startedAt),
        ended_at: new Date(hike.endedAt).toISOString(),
        distance_meters: roundMeters(hike.distanceM),
        moving_time_seconds: Math.round(hike.movingTimeMs / 1000),
        elevation_gain_meters:
            hike.elevationGainM === null
                ? undefined
                : roundMeters(hike.elevationGainM),
        elevation_loss_meters:
            hike.elevationLossM === null
                ? undefined
                : roundMeters(hike.elevationLossM),
        path:
            hike.path.length > 0
                ? {
                      type: "LineString",
                      coordinates: hike.path.map(roundPosition),
                  }
                : undefined,
        note: note.trim() || undefined,
        visibility,
    };
}
