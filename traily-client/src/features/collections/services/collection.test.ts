import type {
    Observation,
    Species,
    SpeciesRarity,
    ValidationStatus,
} from "../types";
import { buildCollection, getProgress, viewCollection } from "./collection";

const RARITIES: SpeciesRarity[] = ["common", "uncommon", "rare", "legendary"];

/** 120 species: 80 of fauna, 40 insects, names in reverse order. */
const SPECIES: Species[] = Array.from({ length: 120 }, (_, i) => ({
    id: `s${i}`,
    commonName: `Espèce ${String(119 - i).padStart(3, "0")}`,
    scientificName: `Species ${i}`,
    category: i < 80 ? "fauna" : "insect",
    rarity: RARITIES[i % 4],
    imageUrl: null,
}));

function seen(
    speciesId: string,
    status: ValidationStatus,
    observedAt = "2026-12-20T10:00:00Z",
): Observation {
    return { id: `${speciesId}-${observedAt}`, speciesId, status, observedAt };
}

const ALL = { category: "all", status: "all", sort: "name" } as const;

describe("buildCollection", () => {
    const entries = buildCollection(SPECIES, [
        seen("s0", "pending", "2026-12-22T10:00:00Z"),
        seen("s0", "validated", "2026-12-21T10:00:00Z"),
        seen("s1", "pending"),
        seen("s2", "rejected"),
    ]);

    it("finds a species once one observation is validated", () => {
        expect(entries[0]).toMatchObject({
            status: "found",
            observationCount: 2,
            lastObservedAt: "2026-12-22T10:00:00Z",
        });
        expect(entries[1].status).toBe("pending");
    });

    it("keeps a species locked when its observation is rejected", () => {
        expect(entries[2]).toMatchObject({
            status: "locked",
            observationCount: 0,
            lastObservedAt: null,
        });
    });

    it("counts only the species found, each once", () => {
        expect(getProgress(entries)).toEqual({
            found: 1,
            total: 120,
            percent: 0,
        });
    });
});

describe("getProgress", () => {
    function progressWith(count: number) {
        return getProgress(
            buildCollection(
                SPECIES,
                SPECIES.slice(0, count).map(({ id }) => seen(id, "validated")),
            ),
        ).percent;
    }

    it("is exact, and 100 only once everything is found", () => {
        expect(progressWith(0)).toBe(0);
        expect(progressWith(30)).toBe(25);
        expect(progressWith(119)).toBe(99);
        expect(progressWith(120)).toBe(100);
    });

    it("is 0 with an empty reference list", () => {
        expect(getProgress([])).toEqual({ found: 0, total: 0, percent: 0 });
    });
});

describe("viewCollection", () => {
    const entries = buildCollection(SPECIES, [
        seen("s5", "validated", "2026-12-20T10:00:00Z"),
        seen("s90", "validated", "2026-12-22T10:00:00Z"),
        seen("s7", "pending", "2026-12-21T10:00:00Z"),
    ]);
    const ids = (view: Parameters<typeof viewCollection>[1]) =>
        viewCollection(entries, view).map(({ id }) => id);

    it("sorts by name without touching the collection", () => {
        const names = viewCollection(entries, ALL).map((e) => e.commonName);
        expect(names).toHaveLength(120);
        expect(names).toEqual([...names].sort());
        expect(entries[0].id).toBe("s0");
    });

    it("filters by category and status together", () => {
        expect(ids({ ...ALL, category: "insect" })).toHaveLength(40);
        expect(ids({ ...ALL, status: "locked" })).toHaveLength(117);
        expect(ids({ ...ALL, status: "pending" })).toEqual(["s7"]);
        expect(ids({ ...ALL, category: "insect", status: "found" })).toEqual([
            "s90",
        ]);
    });

    it("puts the last species seen first", () => {
        expect(ids({ ...ALL, sort: "recent" }).slice(0, 4)).toEqual([
            "s90",
            "s7",
            "s5",
            "s119",
        ]);
    });

    it("puts the rarest first, then by name", () => {
        const sorted = viewCollection(entries, { ...ALL, sort: "rarity" });
        expect(sorted[0]).toMatchObject({ rarity: "legendary", id: "s119" });
        expect(sorted.slice(0, 30).every((e) => e.rarity === "legendary")).toBe(
            true,
        );
        expect(sorted[119].rarity).toBe("common");
    });
});
