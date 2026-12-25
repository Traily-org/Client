import type { HikeElevation } from "../types";

/**
 * Time over which the altitude is averaged, in seconds. Longer than for the
 * one shown live: here, the noise of the GPS would add up.
 */
const AVERAGE_S = 30;
/**
 * Climb or descent needed before it counts, in meters: about the noise left
 * once averaged.
 */
export const ELEVATION_MIN_STEP_M = 10;

export const NO_ELEVATION: HikeElevation = {
    averageM: null,
    countedM: null,
    gainM: null,
    lossM: null,
};

/** Adds the altitude of a fix, `seconds` after the one before. */
export function addAltitude(
    elevation: HikeElevation,
    altitudeM: number | null | undefined,
    seconds: number,
): HikeElevation {
    if (altitudeM == null) return elevation;
    const { averageM, countedM } = elevation;
    const gainM = elevation.gainM ?? 0;
    const lossM = elevation.lossM ?? 0;
    if (averageM === null || countedM === null) {
        return { averageM: altitudeM, countedM: altitudeM, gainM, lossM };
    }
    const weight = 1 - Math.exp(-seconds / AVERAGE_S);
    const average = averageM + weight * (altitudeM - averageM);
    const climbed = average - countedM;
    if (Math.abs(climbed) < ELEVATION_MIN_STEP_M) {
        return { averageM: average, countedM, gainM, lossM };
    }
    return {
        averageM: average,
        countedM: average,
        gainM: gainM + Math.max(climbed, 0),
        lossM: lossM + Math.max(-climbed, 0),
    };
}

/** After a pause: the climb made meanwhile isn't counted. */
export function skipClimb(elevation: HikeElevation): HikeElevation {
    return { ...elevation, averageM: null, countedM: null };
}
