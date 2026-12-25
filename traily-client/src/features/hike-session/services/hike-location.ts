import type { LngLat, LocationFix } from "../types";
import { recordFix } from "./hike-session";
import { MAX_ACCURACY_M } from "./hike-tracking";
import { backgroundLocation } from "./background-location";
import { createPaceMeter, SAMPLING, type Sampling } from "./gps-sampling";
import type {
    LocationAccess,
    LocationSource,
    LocationWatch,
} from "./location-source";

/** What keeps the hike from being recorded. */
export type LocationProblem = Exclude<LocationAccess, "granted"> | "failed";

export type HikeLocationStatus =
    | "off"
    /** Checking the access, or asking the user for it. */
    | "starting"
    /** On, without a precise position for now. */
    | "searching"
    | "tracking"
    | LocationProblem;

/** Time without a precise fix before the signal counts as lost. */
export const SIGNAL_LOST_MS = 20_000;
/** Phones may first give their last known position, however old. */
const STALE_FIX_MS = 10_000;

const NOT_PROBLEMS: readonly HikeLocationStatus[] = [
    "off",
    "starting",
    "searching",
    "tracking",
];

export type HikeLocation = ReturnType<typeof createHikeLocation>;

/**
 * Feeds the hike with the positions of a source between `start` and `stop`,
 * and tells how the GPS is doing. Knows nothing of the screens.
 */
export function createHikeLocation(
    source: LocationSource,
    record: (fix: LocationFix, route: LngLat[]) => void,
) {
    let status: HikeLocationStatus = "off";
    let route: LngLat[] = [];
    /** Bumped at each start and stop: what an older run gives is ignored. */
    let run = 0;
    let watch: LocationWatch | null = null;
    let meter = createPaceMeter();
    let batterySaver = false;
    let signalTimer: ReturnType<typeof setTimeout> | undefined;
    const listeners = new Set<() => void>();

    /** What to ask of the GPS now. */
    function sampling(): Sampling {
        return SAMPLING[batterySaver ? "saver" : "normal"][meter.getPace()];
    }

    function notify() {
        listeners.forEach((listener) => listener());
    }

    function setStatus(next: HikeLocationStatus) {
        if (next === status) return;
        status = next;
        notify();
    }

    /** Ends the current run, whatever it was doing. */
    function close(next: HikeLocationStatus) {
        run++;
        clearTimeout(signalTimer);
        void watch?.stop();
        watch = null;
        setStatus(next);
    }

    function waitForSignal(current: number) {
        clearTimeout(signalTimer);
        signalTimer = setTimeout(() => {
            setStatus("searching");
            void explainLoss(current);
        }, SIGNAL_LOST_MS);
    }

    /** The user may have turned the location off meanwhile. */
    async function explainLoss(current: number) {
        try {
            const access = await source.getAccess(false);
            if (run === current && access !== "granted") close(access);
        } catch {
            // Still searching.
        }
    }

    async function open(prompt: boolean) {
        const current = ++run;
        if (prompt) setStatus("starting");
        try {
            const access = await source.getAccess(prompt);
            if (run !== current) return;
            if (access !== "granted") {
                setStatus(access);
                return;
            }
            setStatus("searching");
            waitForSignal(current);
            let first = true;
            meter = createPaceMeter();
            const opened = await source.watch(
                (fix) => {
                    if (run !== current) return;
                    // Only the first one: a phone whose clock is ahead would
                    // make every fix look old.
                    const stale =
                        first && Date.now() - fix.timestamp > STALE_FIX_MS;
                    first = false;
                    if (stale) return;
                    record(fix, route);
                    meter.add(fix);
                    void watch?.adapt?.(sampling());
                    if (fix.accuracyM > MAX_ACCURACY_M) return;
                    setStatus("tracking");
                    waitForSignal(current);
                },
                () => {
                    if (run === current) close("failed");
                },
                sampling(),
            );
            if (run !== current) {
                void opened.stop();
                return;
            }
            watch = opened;
            if (!opened.background) notify();
        } catch {
            if (run === current) close("failed");
        }
    }

    return {
        getStatus: () => status,
        /** False when the recording stops with the app off screen. */
        recordsInBackground: () => watch?.background ?? true,
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        /** Turns the GPS on, asking the user for access if needed. */
        start(nextRoute: LngLat[]) {
            route = nextRoute;
            close("off");
            void open(true);
        },
        /** Route the next fixes are matched against. */
        setRoute(nextRoute: LngLat[]) {
            route = nextRoute;
        },
        /** Spares the battery, for a slightly less precise track. */
        setBatterySaver(on: boolean) {
            batterySaver = on;
            void watch?.adapt?.(sampling());
        },
        stop: () => close("off"),
        /** The screens go, not the hike: lets the phone go on recording it. */
        leave() {
            const left = watch;
            if (left?.leave) {
                left.leave();
                watch = null;
            }
            close("off");
        },
        /** The user wants to try again: asks for access if needed. */
        retry() {
            if (status !== "off") void open(true);
        },
        /** After a problem, tries again without asking anything. */
        recheck() {
            if (!NOT_PROBLEMS.includes(status)) void open(false);
        },
    };
}

/** The phone's GPS feeding the current hike. */
export const hikeLocation = createHikeLocation(backgroundLocation, recordFix);
