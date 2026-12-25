import { isUuid } from "@/utils/uuid";

import {
    formatDistanceKm,
    formatDirection,
    formatDistanceM,
    formatElapsed,
    formatAltitude,
    formatSpeed,
    getElapsedMs,
    getProgressShare,
} from "./hike-metrics";
import {
    clearHikeTrail,
    discardHike,
    endHike,
    getHikeSession,
    pauseHike,
    recordFix,
    restoreHike,
    resumeHike,
    selectHikeTrail,
    startHike,
} from "./hike-session";
import type { LngLat } from "../types";

const TRAIL = {
    id: "semnoz",
    name: "Tour du Semnoz",
    distanceKm: 2,
    elevationGainM: 620,
};
const ROUTE: LngLat[] = [
    [6.1, 45.8],
    [6.1, 45.801],
];
const MINUTE = 60_000;

describe("hike session", () => {
    beforeEach(() => discardHike());

    it("keeps the picked trail until the hike ends", () => {
        selectHikeTrail(TRAIL);
        startHike(0);
        expect(getHikeSession().trail).toEqual(TRAIL);
        discardHike();
        expect(getHikeSession()).toMatchObject({ status: "idle", trail: null });
    });

    it("ignores trail changes once started", () => {
        selectHikeTrail(TRAIL);
        startHike(0);
        selectHikeTrail({ ...TRAIL, id: "other" });
        clearHikeTrail();
        expect(getHikeSession().trail?.id).toBe("semnoz");
    });

    it("does not start without a trail", () => {
        startHike(0);
        expect(getHikeSession().status).toBe("idle");
    });

    it("stops the clock while paused", () => {
        selectHikeTrail(TRAIL);
        startHike(0);
        pauseHike(10 * MINUTE);
        expect(getElapsedMs(getHikeSession(), 25 * MINUTE)).toBe(10 * MINUTE);
        resumeHike(30 * MINUTE);
        expect(getElapsedMs(getHikeSession(), 35 * MINUTE)).toBe(15 * MINUTE);
    });

    it("never counts time before the current stretch started", () => {
        selectHikeTrail(TRAIL);
        startHike(10 * MINUTE);
        expect(getElapsedMs(getHikeSession(), 5 * MINUTE)).toBe(0);
    });

    it("doesn't count the way made during a pause", () => {
        selectHikeTrail(TRAIL);
        startHike(0);
        recordFix({ lngLat: ROUTE[0], accuracyM: 5, timestamp: 1000 }, ROUTE);
        pauseHike(MINUTE);
        resumeHike(30 * MINUTE);
        recordFix(
            { lngLat: ROUTE[1], accuracyM: 5, timestamp: 31 * MINUTE },
            ROUTE,
        );
        expect(getHikeSession().tracking).toMatchObject({
            distanceM: 0,
            track: ROUTE,
            segmentStarts: [1],
        });
    });

    it("gives each hike its own id and start", () => {
        selectHikeTrail(TRAIL);
        expect(getHikeSession()).toMatchObject({ id: null, startedAt: null });
        startHike(MINUTE);
        const { id, startedAt } = getHikeSession();
        expect(isUuid(id ?? "")).toBe(true);
        expect(startedAt).toBe(MINUTE);
        pauseHike(2 * MINUTE);
        resumeHike(3 * MINUTE);
        expect(getHikeSession()).toMatchObject({ id, startedAt });

        discardHike();
        selectHikeTrail(TRAIL);
        startHike(4 * MINUTE);
        expect(getHikeSession().id).not.toBe(id);
    });

    it("keeps the ended hike until it is discarded", () => {
        selectHikeTrail(TRAIL);
        endHike();
        expect(getHikeSession().status).toBe("idle");

        startHike(0);
        recordFix({ lngLat: ROUTE[0], accuracyM: 5, timestamp: 1000 }, ROUTE);
        const { id, tracking } = getHikeSession();
        endHike(10 * MINUTE);
        const ended = getHikeSession();
        expect(ended).toMatchObject({
            id,
            status: "ended",
            trail: TRAIL,
            startedAt: 0,
            endedAt: 10 * MINUTE,
            elapsedBeforeMs: 10 * MINUTE,
            runningSince: null,
            tracking,
        });

        // Nothing changes it any more.
        endHike(20 * MINUTE);
        resumeHike(20 * MINUTE);
        startHike(20 * MINUTE);
        selectHikeTrail({ ...TRAIL, id: "other" });
        expect(getHikeSession()).toBe(ended);

        discardHike();
        expect(getHikeSession()).toMatchObject({ status: "idle", trail: null });
    });

    it("never ends before it started, whatever the phone's clock", () => {
        selectHikeTrail(TRAIL);
        startHike(10 * MINUTE);
        endHike(5 * MINUTE);
        expect(getHikeSession().endedAt).toBe(10 * MINUTE);
    });

    it("ends a hike saved by an older version, without id nor start", () => {
        selectHikeTrail(TRAIL);
        restoreHike({
            ...getHikeSession(),
            status: "paused",
            elapsedBeforeMs: 3 * MINUTE,
        });
        endHike(10 * MINUTE);
        expect(getHikeSession().startedAt).toBe(7 * MINUTE);
        expect(isUuid(getHikeSession().id ?? "")).toBe(true);
    });
});

describe("hike metrics", () => {
    it("tells the share of the route behind the walker", () => {
        const tracking = getHikeSession().tracking;
        expect(getProgressShare(tracking)).toBe(0);
        expect(
            getProgressShare({
                ...tracking,
                progressM: 500,
                routeLengthM: 2000,
            }),
        ).toBe(0.25);
    });

    it("formats time and distance for display", () => {
        expect(formatElapsed(4 * MINUTE + 7_000)).toBe("4:07");
        expect(formatElapsed(64 * MINUTE + 7_000)).toBe("1:04:07");
        expect(formatDistanceKm(2.44)).toBe("2,4 km");
        expect(formatDistanceM(34.6)).toBe("35 m");
        expect(formatDistanceM(1240)).toBe("1,2 km");
    });

    it("formats the speed and altitude, a dash when unknown", () => {
        expect(formatSpeed(1.25)).toBe("4,5 km/h");
        expect(formatSpeed(null)).toBe("–");
        expect(formatAltitude(849.6)).toBe("850 m");
        expect(formatAltitude(1240)).toBe("1\u202f240 m");
        expect(formatAltitude(-3)).toBe("-3 m");
        expect(formatAltitude(null)).toBe("–");
    });

    it("names the closest compass point", () => {
        expect(formatDirection(0)).toBe("au nord");
        expect(formatDirection(50)).toBe("au nord-est");
        expect(formatDirection(-90)).toBe("à l’ouest");
        expect(formatDirection(350)).toBe("au nord");
    });
});
