import { describe, expect, it } from "vitest";

import {
    describeIdentification,
    otherProposals,
} from "./describe-identification";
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

describe("otherProposals", () => {
    const three = [
        { species: "Bellis perennis", common_name: "Pâquerette", score: 0.9 },
        {
            species: "Leucanthemum vulgare",
            common_name: "Marguerite",
            score: 0.06,
        },
        { species: "Taraxacum officinale", common_name: null, score: 0.03 },
    ];

    it("lists the other proposals, without the recognised species", () => {
        expect(otherProposals({ ...daisy, alternatives: three })).toEqual(
            three.slice(1),
        );
    });

    it("keeps at most two proposals", () => {
        const four = [
            ...three,
            { species: "X y", common_name: null, score: 0.01 },
        ];
        expect(otherProposals({ ...daisy, alternatives: four })).toHaveLength(
            2,
        );
    });

    it("skips the lead proposal when the AI abstains", () => {
        const abstained = {
            ...daisy,
            species: null,
            abstained: true,
            alternatives: three,
        };
        expect(otherProposals(abstained)).toEqual(three.slice(1));
    });

    it("has nothing to propose when identification is unavailable", () => {
        expect(otherProposals(null)).toEqual([]);
    });
});
