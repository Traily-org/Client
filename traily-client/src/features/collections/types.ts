export type SpeciesCategory = "flora" | "fauna" | "insect";

/** Same values as the API, from most to least common. */
export type SpeciesRarity = "common" | "uncommon" | "rare" | "legendary";

/** Species of the reference database. */
export interface Species {
    id: string;
    commonName: string;
    scientificName: string;
    category: SpeciesCategory;
    rarity: SpeciesRarity;
    imageUrl: string | null;
}

export type ValidationStatus = "pending" | "validated" | "rejected";

/** What the hiker saw once, as far as a collection needs to know. */
export interface Observation {
    id: string;
    speciesId: string;
    status: ValidationStatus;
    /** ISO 8601 date, UTC. */
    observedAt: string;
}

/**
 * Where a species stands in the collection: found once an observation is
 * validated, pending while one waits for its validation, locked otherwise.
 */
export type EntryStatus = "found" | "pending" | "locked";

export interface CollectionEntry extends Species {
    status: EntryStatus;
    /** Observations that count for the status, rejected ones left out. */
    observationCount: number;
    /** ISO 8601 date of the last one, null while locked. */
    lastObservedAt: string | null;
}
