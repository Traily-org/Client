import type {
    CollectionEntry,
    EntryStatus,
    Observation,
    Species,
    SpeciesCategory,
    SpeciesRarity,
} from "../types";

export type StatusFilter = "all" | EntryStatus;
export type CollectionSort = "name" | "recent" | "rarity";

export interface CollectionView {
    category: SpeciesCategory | "all";
    status: StatusFilter;
    sort: CollectionSort;
}

export interface CollectionProgress {
    found: number;
    total: number;
    /** Whole percentage, rounded down: 100 only once everything is found. */
    percent: number;
}

const RARITY_RANK: Record<SpeciesRarity, number> = {
    legendary: 0,
    rare: 1,
    uncommon: 2,
    common: 3,
};

/** Every species of the reference list, with what the hiker saw of it. */
export function buildCollection(
    species: Species[],
    observations: Observation[],
): CollectionEntry[] {
    const seen = new Map<string, Observation[]>();
    for (const observation of observations) {
        if (observation.status === "rejected") continue;
        const list = seen.get(observation.speciesId);
        if (list) list.push(observation);
        else seen.set(observation.speciesId, [observation]);
    }
    return species.map((item) => {
        const own = seen.get(item.id) ?? [];
        const validated = own.some(({ status }) => status === "validated");
        return {
            ...item,
            status: validated ? "found" : own.length > 0 ? "pending" : "locked",
            observationCount: own.length,
            lastObservedAt: own.reduce<string | null>(
                (last, { observedAt }) =>
                    last === null || Date.parse(observedAt) > Date.parse(last)
                        ? observedAt
                        : last,
                null,
            ),
        };
    });
}

/** Share of the reference list found; pending species don't count yet. */
export function getProgress(entries: CollectionEntry[]): CollectionProgress {
    const total = entries.length;
    const found = entries.filter(({ status }) => status === "found").length;
    return {
        found,
        total,
        percent: total === 0 ? 0 : Math.floor((found * 100) / total),
    };
}

function byName(a: CollectionEntry, b: CollectionEntry): number {
    return a.commonName.localeCompare(b.commonName, "fr");
}

function seenAt({ lastObservedAt }: CollectionEntry): number {
    return lastObservedAt === null ? 0 : Date.parse(lastObservedAt);
}

const COMPARE: Record<
    CollectionSort,
    (a: CollectionEntry, b: CollectionEntry) => number
> = {
    name: byName,
    // Last seen first, then the species never seen.
    recent: (a, b) => seenAt(b) - seenAt(a) || byName(a, b),
    rarity: (a, b) =>
        RARITY_RANK[a.rarity] - RARITY_RANK[b.rarity] || byName(a, b),
};

/** The entries to show, filtered then sorted; names break the ties. */
export function viewCollection(
    entries: CollectionEntry[],
    { category, status, sort }: CollectionView,
): CollectionEntry[] {
    return entries
        .filter(
            (entry) =>
                (category === "all" || entry.category === category) &&
                (status === "all" || entry.status === status),
        )
        .sort(COMPARE[sort]);
}
