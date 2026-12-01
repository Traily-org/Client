import { createPreference } from "@/lib/preferences";

/** When each trail's offline map last showed as saved, by trail, in ms. */
type TrailMapUsage = Record<string, number>;

function parseUsage(stored: unknown): TrailMapUsage | undefined {
    if (typeof stored !== "object" || stored === null) return undefined;
    const usage: TrailMapUsage = {};
    for (const [trailId, at] of Object.entries(stored)) {
        if (typeof at === "number") usage[trailId] = at;
    }
    return usage;
}

// Kept on the device: the offline maps expire after a while unused.
const usage = createPreference<TrailMapUsage>(
    "offlineMapUsage",
    {},
    parseUsage,
);

export function getTrailMapUsage(): TrailMapUsage {
    return usage.get();
}

/** The trail's offline map showed as saved: it stays a while longer. */
export function markTrailMapUsed(trailId: string, now = Date.now()) {
    usage.set({ ...usage.get(), [trailId]: now });
}
