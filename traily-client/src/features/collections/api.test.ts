import type { ApiClient } from "@/lib/api/client";

import { createCollectionApi } from "./api";
import {
    createFakeCollectionServer,
    speciesDto,
} from "./testing/fake-collection-server";

function setup(count: number) {
    const server = createFakeCollectionServer([
        ...Array.from({ length: count }, (_, i) =>
            speciesDto(`bird-${i}`, "fauna"),
        ),
        speciesDto("ladybird", "insect", {
            common_name: "Coccinelle",
            scientific_name: "Coccinella septempunctata",
            rarity: "rare",
            image_url: "https://img.test/ladybird.jpg",
        }),
        speciesDto("daisy", "flora"),
    ]);
    const api = createCollectionApi({
        request: server.request as ApiClient["request"],
    });
    return { server, api };
}

describe("collection api", () => {
    it("reads every page of each category", async () => {
        const { server, api } = setup(650);
        const species = await api.listSpecies(["fauna", "insect"]);

        expect(species).toHaveLength(651);
        expect(new Set(species.map(({ id }) => id)).size).toBe(651);
        expect(species.some(({ id }) => id === "daisy")).toBe(false);
        // 7 pages of fauna, 1 of insects.
        expect(server.requests).toHaveLength(8);
    });

    it("converts the species to the app's names", async () => {
        const { api } = setup(0);
        await expect(api.listSpecies(["insect"])).resolves.toEqual([
            {
                id: "ladybird",
                commonName: "Coccinelle",
                scientificName: "Coccinella septempunctata",
                category: "insect",
                rarity: "rare",
                imageUrl: "https://img.test/ladybird.jpg",
            },
        ]);
    });

    it("counts once an item that comes on two pages", async () => {
        const request = jest.fn(async (path: string) => ({
            items: path.endsWith("offset=0")
                ? [speciesDto("a", "fauna"), speciesDto("b", "fauna")]
                : [speciesDto("b", "fauna"), speciesDto("c", "fauna")],
            total: 101,
        }));
        const api = createCollectionApi({
            request: request as unknown as ApiClient["request"],
        });
        const species = await api.listSpecies(["fauna"]);
        expect(species.map(({ id }) => id)).toEqual(["a", "b", "c"]);
    });

    it("leaves out an observation without species", async () => {
        const api = createCollectionApi({
            request: (async () => ({
                items: [
                    {
                        id: "o1",
                        species: null,
                        validation_status: "pending",
                        observed_at: "2026-12-20T10:00:00Z",
                    },
                    {
                        id: "o2",
                        species: { id: "fox" },
                        validation_status: "validated",
                        observed_at: "2026-12-21T10:00:00Z",
                    },
                ],
                total: 2,
            })) as unknown as ApiClient["request"],
        });
        await expect(api.listObservations(["fauna"])).resolves.toEqual([
            {
                id: "o2",
                speciesId: "fox",
                status: "validated",
                observedAt: "2026-12-21T10:00:00Z",
            },
        ]);
    });
});
