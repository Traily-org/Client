import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import { collectionApi } from "../instance";
import { buildCollection } from "../services/collection";
import type { CollectionEntry, Species, SpeciesCategory } from "../types";

/**
 * Wait between two looks at the observations while the screen is shown: with
 * the time of a request, a validation shows in less than a minute.
 */
export const REFRESH_MS = 30_000;

interface CollectionState {
    /** Null until the first load ends. */
    entries: CollectionEntry[] | null;
    /** The last load failed; the entries of the one before stay. */
    failed: boolean;
    /** The hiker asked for a reload, still running. */
    refreshing: boolean;
}

/**
 * Collection of the signed-in hiker in these categories (a constant array).
 * Loaded each time the screen is shown, then kept up to date while it is.
 */
export function useCollection(categories: readonly SpeciesCategory[]) {
    const [state, setState] = useState<CollectionState>({
        entries: null,
        failed: false,
        refreshing: false,
    });
    const [attempt, setAttempt] = useState(0);

    useFocusEffect(
        useCallback(() => {
            let active = true;
            let timer: ReturnType<typeof setTimeout> | undefined;
            // The reference list hardly changes: once per visit is enough.
            let species: Species[] | null = null;

            async function load() {
                const result = await Promise.all([
                    species ?? collectionApi.listSpecies(categories),
                    collectionApi.listObservations(categories),
                ]).catch(() => null);
                if (!active) return;
                if (result) species = result[0];
                setState((current) => ({
                    entries: result
                        ? buildCollection(result[0], result[1])
                        : current.entries,
                    failed: result === null,
                    refreshing: false,
                }));
                timer = setTimeout(() => void load(), REFRESH_MS);
            }

            void load();
            return () => {
                active = false;
                clearTimeout(timer);
            };
            // eslint-disable-next-line react-hooks/exhaustive-deps -- a new attempt loads again
        }, [categories, attempt]),
    );

    return {
        ...state,
        refresh: () => {
            setState((current) => ({ ...current, refreshing: true }));
            setAttempt((count) => count + 1);
        },
    };
}
