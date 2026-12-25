import type { ApiClient } from "@/lib/api";

import type {
    Observation,
    Species,
    SpeciesCategory,
    SpeciesRarity,
    ValidationStatus,
} from "./types";

// Species and observations as the API returns them (GET /species,
// GET /users/me/observations): only the fields a collection reads.

export interface SpeciesDto {
    id: string;
    common_name: string;
    scientific_name: string;
    category: SpeciesCategory;
    rarity: SpeciesRarity;
    image_url: string | null;
}

export interface ObservationDto {
    id: string;
    /** Null until the species is known: never listed with a category. */
    species: { id: string } | null;
    validation_status: ValidationStatus;
    observed_at: string;
}

export interface PageDto<T> {
    items: T[];
    total: number;
}

/** Largest page the API gives. */
export const PAGE_SIZE = 100;
/** Pages asked at the same time. */
const PARALLEL_PAGES = 4;

export interface CollectionApi {
    /** The whole reference list of these categories. */
    listSpecies(categories: readonly SpeciesCategory[]): Promise<Species[]>;
    /** Every observation of the signed-in hiker in these categories. */
    listObservations(
        categories: readonly SpeciesCategory[],
    ): Promise<Observation[]>;
}

export function createCollectionApi(client: ApiClient): CollectionApi {
    async function listAll<T extends { id: string }>(
        path: string,
        category: SpeciesCategory,
    ): Promise<T[]> {
        const getPage = (page: number) =>
            client.request<PageDto<T>>(
                `${path}?category=${category}&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`,
            );
        const first = await getPage(0);
        const pages = [first];
        const count = Math.ceil(first.total / PAGE_SIZE);
        for (let start = 1; start < count; start += PARALLEL_PAGES) {
            const length = Math.min(PARALLEL_PAGES, count - start);
            pages.push(
                ...(await Promise.all(
                    Array.from({ length }, (_, i) => getPage(start + i)),
                )),
            );
        }
        // An item added meanwhile shifts the pages: the same one comes twice.
        const byId = new Map(
            pages.flatMap((page) => page.items).map((item) => [item.id, item]),
        );
        return [...byId.values()];
    }

    async function listEach<T extends { id: string }>(
        path: string,
        categories: readonly SpeciesCategory[],
    ): Promise<T[]> {
        const lists = await Promise.all(
            categories.map((category) => listAll<T>(path, category)),
        );
        return lists.flat();
    }

    return {
        async listSpecies(categories) {
            const dtos = await listEach<SpeciesDto>("/species", categories);
            return dtos.map((dto) => ({
                id: dto.id,
                commonName: dto.common_name,
                scientificName: dto.scientific_name,
                category: dto.category,
                rarity: dto.rarity,
                imageUrl: dto.image_url,
            }));
        },
        async listObservations(categories) {
            const dtos = await listEach<ObservationDto>(
                "/users/me/observations",
                categories,
            );
            return dtos.flatMap((dto) =>
                dto.species
                    ? [
                          {
                              id: dto.id,
                              speciesId: dto.species.id,
                              status: dto.validation_status,
                              observedAt: dto.observed_at,
                          },
                      ]
                    : [],
            );
        },
    };
}
