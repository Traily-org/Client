import type { LocationFix } from "../types";
import { MAX_ACCURACY_M, MAX_SPEED_MPS } from "./hike-tracking";
import { metersBetween } from "./polyline";

/** How fast the walker goes, slowest first. */
const PACES = ["still", "slow", "walking", "fast"] as const;
export type Pace = (typeof PACES)[number];

/** Speeds to reach the next pace, in m/s. */
const SPEED_UP_MPS = [0.4, 0.95, 1.9];
/** Speeds to fall back from it: lower, so the pace doesn't flicker. */
const SLOW_DOWN_MPS = [0.25, 0.7, 1.5];

/** Going faster shows in the track at once, so it is followed quickly. */
const FASTER_AFTER_MS = 5_000;
/** Going slower only saves battery: not for a short stop. */
export const SLOWER_AFTER_MS = 30_000;
/** Time over which the speed is averaged. */
const SPEED_AVERAGE_MS = 8_000;

/** What is asked of the phone's GPS. */
export interface Sampling {
    /** Time between two fixes. Android only: iOS decides by itself. */
    intervalMs: number;
    /** The best the GPS can do, or within about 10 m (iOS only). */
    precise: boolean;
}

/**
 * With the app off screen, the phone gives its fixes together this often,
 * rather than wake the app up for each: none is left out.
 */
export const BACKGROUND_BATCH_MS = 10_000;

/**
 * Android can't change the sampling with the app off screen: a phone put away
 * while resting keeps the sparsest one. It must still draw a usable track.
 */
export const SAMPLING: Record<"normal" | "saver", Record<Pace, Sampling>> = {
    normal: {
        still: { intervalMs: 5_000, precise: false },
        slow: { intervalMs: 3_000, precise: true },
        walking: { intervalMs: 2_000, precise: true },
        fast: { intervalMs: 1_000, precise: true },
    },
    saver: {
        still: { intervalMs: 8_000, precise: false },
        slow: { intervalMs: 8_000, precise: false },
        walking: { intervalMs: 5_000, precise: false },
        fast: { intervalMs: 3_000, precise: false },
    },
};

function paceAt(speed: number, current: number): number {
    let pace = current;
    while (pace < SPEED_UP_MPS.length && speed >= SPEED_UP_MPS[pace]) pace++;
    while (pace > 0 && speed < SLOW_DOWN_MPS[pace - 1]) pace--;
    return pace;
}

export type PaceMeter = ReturnType<typeof createPaceMeter>;

/** Tells the walker's pace from the fixes, by the time they were taken. */
export function createPaceMeter() {
    let pace = PACES.indexOf("walking");
    let speed: number | null = null;
    let last: LocationFix | null = null;
    /** Since when the speed calls for a faster (1) or slower (-1) pace. */
    let change = { direction: 0, since: 0 };

    return {
        getPace: (): Pace => PACES[pace],
        /** Takes a fix into account; gives the pace from then on. */
        add(fix: LocationFix): Pace {
            const elapsedMs = last ? fix.timestamp - last.timestamp : 0;
            if (fix.accuracyM > MAX_ACCURACY_M || (last && elapsedMs <= 0)) {
                return PACES[pace];
            }
            const measured =
                fix.speedMps ??
                (last &&
                    metersBetween(last.lngLat, fix.lngLat) /
                        (elapsedMs / 1000));
            if (measured !== null && measured > MAX_SPEED_MPS) {
                return PACES[pace];
            }
            last = fix;
            if (measured === null) return PACES[pace];
            const weight = 1 - Math.exp(-elapsedMs / SPEED_AVERAGE_MS);
            speed =
                speed === null ? measured : speed + weight * (measured - speed);

            const next = paceAt(speed, pace);
            const direction = Math.sign(next - pace);
            if (direction !== change.direction) {
                change = { direction, since: fix.timestamp };
            }
            const delay = direction > 0 ? FASTER_AFTER_MS : SLOWER_AFTER_MS;
            if (direction !== 0 && fix.timestamp - change.since >= delay) {
                pace = next;
                change = { direction: 0, since: fix.timestamp };
            }
            return PACES[pace];
        },
    };
}
