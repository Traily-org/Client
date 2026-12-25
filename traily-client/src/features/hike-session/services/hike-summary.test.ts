import type { HikeSession, LngLat } from "../types";
import { getHikeSession } from "./hike-session";
import { summarizeHike, toFinishBody, toStartBody } from "./hike-summary";
import { offsetBy } from "./polyline";

const ID = "7b0c5a52-6a53-4b8e-9b59-0d5c5a0c1f11";
const TRAIL = {
    id: "20000000-0000-4000-8000-000000000001",
    name: "Tour du Semnoz",
    distanceKm: 2,
    elevationGainM: 620,
};
const START: LngLat = [6.1, 45.9];
const STARTED_AT = Date.parse("2026-12-20T09:00:00Z");
const REVIEW = { note: "", visibility: "private" } as const;

function ended(changes: Partial<HikeSession["tracking"]> = {}): HikeSession {
    const idle = getHikeSession();
    return {
        ...idle,
        id: ID,
        trail: TRAIL,
        status: "ended",
        startedAt: STARTED_AT,
        endedAt: STARTED_AT + 3_600_000,
        elapsedBeforeMs: 3_000_400,
        tracking: { ...idle.tracking, distanceM: 1234.56, ...changes },
    };
}

function finishBody(session: HikeSession, review = {}) {
    return toFinishBody(summarizeHike(session)!, { ...REVIEW, ...review });
}

describe("hike summary", () => {
    it("only exists once the hike ended", () => {
        expect(summarizeHike(getHikeSession())).toBeNull();
        expect(summarizeHike({ ...ended(), status: "paused" })).toBeNull();
    });

    it("sends what the server expects", () => {
        const track = [0, 50, 100].map((north) => offsetBy(START, 0, north));
        const session = ended({
            track,
            elevation: { averageM: 0, countedM: 0, gainM: 420.04, lossM: 0 },
        });
        expect(
            finishBody(session, { note: " Belle vue ", visibility: "public" }),
        ).toEqual({
            trail_id: TRAIL.id,
            started_at: "2026-12-20T09:00:00.000Z",
            ended_at: "2026-12-20T10:00:00.000Z",
            distance_meters: 1234.6,
            moving_time_seconds: 3000,
            elevation_gain_meters: 420,
            elevation_loss_meters: 0,
            path: {
                type: "LineString",
                // Straight: only its ends are left.
                coordinates: [START, [6.1, 45.900898]],
            },
            note: "Belle vue",
            visibility: "public",
        });
    });

    it("leaves out what the phone didn't measure", () => {
        // A single position isn't a line, which the server would refuse.
        const body = JSON.parse(
            JSON.stringify(finishBody(ended({ track: [START] }))),
        );
        expect(Object.keys(body).sort()).toEqual([
            "distance_meters",
            "ended_at",
            "moving_time_seconds",
            "started_at",
            "trail_id",
            "visibility",
        ]);
    });

    it("keeps where the pauses were made", () => {
        const track = [0, 50, 100, 150].map((north) =>
            offsetBy(START, 0, north),
        );
        const session = ended({ track, segmentStarts: [2] });
        expect(summarizeHike(session)?.path).toEqual(track);
    });

    it("doesn't name a trail the server doesn't know", () => {
        expect(toStartBody({ ...TRAIL, id: "semnoz" }, STARTED_AT)).toEqual({
            started_at: "2026-12-20T09:00:00.000Z",
        });
    });
});
