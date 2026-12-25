import { ApiError } from "@/lib/api/client";

import type { ObservationDto, SpeciesDto } from "../api";
import type { SpeciesCategory, ValidationStatus } from "../types";

export function speciesDto(
    id: string,
    category: SpeciesCategory,
    fields: Partial<SpeciesDto> = {},
): SpeciesDto {
    return {
        id,
        category,
        common_name: id,
        scientific_name: `${id} sp.`,
        rarity: "common",
        image_url: null,
        ...fields,
    };
}

/**
 * Species and observations endpoints of the backend, in memory, with the same
 * rules: filtered by category, 100 items per page at most.
 */
export function createFakeCollectionServer(species: SpeciesDto[]) {
    const observations: ObservationDto[] = [];
    const requests: string[] = [];
    let offline = false;

    return {
        /** Every path received. */
        requests,
        setOffline(value: boolean) {
            offline = value;
        },
        observe(
            speciesId: string,
            validation_status: ValidationStatus,
            observed_at = "2026-12-20T10:00:00Z",
        ) {
            observations.push({
                id: `o-${observations.length}`,
                species: { id: speciesId },
                validation_status,
                observed_at,
            });
        },
        async request(path: string) {
            requests.push(path);
            if (offline) throw new ApiError(0, "network_error", "offline");
            const [route, query] = path.split("?");
            const params = new URLSearchParams(query);
            const category = params.get("category");
            const limit = Number(params.get("limit"));
            const offset = Number(params.get("offset"));
            if (limit > 100) throw new ApiError(400, "VALIDATION_ERROR", "");
            const all =
                route === "/species"
                    ? species.filter((item) => item.category === category)
                    : observations.filter(
                          (item) =>
                              species.find(({ id }) => id === item.species?.id)
                                  ?.category === category,
                      );
            return {
                items: all.slice(offset, offset + limit),
                total: all.length,
                limit,
                offset,
            };
        },
    };
}
