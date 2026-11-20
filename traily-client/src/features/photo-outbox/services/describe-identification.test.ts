import { describe, expect, it } from "vitest";

import { describeIdentification } from "./describe-identification";
import type { Identification } from "./photo-api";

const daisy: Identification = {
    species: "Bellis perennis",
    common_name: "Pâquerette",
    confidence: 0.912,
    abstained: false,
    abstain_reason: null,
    alternatives: [
        { species: "Bellis perennis", common_name: "Pâquerette", score: 0.912 },
    ],
};

describe("describeIdentification", () => {
    it("names the species with its confidence", () => {
        expect(describeIdentification(daisy)).toBe("Pâquerette (91 %)");
    });

    it("falls back to the scientific name", () => {
        expect(describeIdentification({ ...daisy, common_name: null })).toBe(
            "Bellis perennis (91 %)",
        );
    });

    it("shows the best proposal when the AI abstains", () => {
        const unsure: Identification = {
            ...daisy,
            species: null,
            common_name: null,
            confidence: 0.43,
            abstained: true,
            abstain_reason: "low_confidence",
            alternatives: [
                { species: "Urtica dioica", common_name: null, score: 0.43 },
            ],
        };

        expect(describeIdentification(unsure)).toBe(
            "Non reconnue, piste : Urtica dioica (43 %)",
        );
    });

    it("says when the AI is unavailable", () => {
        expect(describeIdentification(null)).toBe(
            "Identification indisponible",
        );
    });
});
