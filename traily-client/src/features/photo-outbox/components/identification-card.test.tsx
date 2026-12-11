import { fireEvent, render, screen } from "@testing-library/react-native";

import type { Identification, SentPhoto } from "../services/photo-api";
import { IdentificationCard } from "./identification-card";

const PHOTO_URI = "file:///sent/p1.jpg";

function identification(
    overrides: Partial<Identification> = {},
): Identification {
    return {
        species: "Gentiana lutea",
        common_name: "Grande gentiane",
        confidence: 0.92,
        abstained: false,
        abstain_reason: null,
        alternatives: [
            {
                species: "Gentiana lutea",
                common_name: "Grande gentiane",
                score: 0.92,
            },
            { species: "Veratrum album", common_name: null, score: 0.05 },
            {
                species: "Gentiana punctata",
                common_name: "Gentiane ponctuée",
                score: 0.02,
            },
            { species: "Arnica montana", common_name: "Arnica", score: 0.01 },
        ],
        ...overrides,
    };
}

function renderCard(sent: Partial<SentPhoto> = {}) {
    render(
        <IdentificationCard
            sent={{
                photoUri: PHOTO_URI,
                identification: identification(),
                ...sent,
            }}
        />,
    );
}

describe("IdentificationCard", () => {
    it("names the species found, its latin name and the confidence", () => {
        renderCard();

        expect(screen.getByText("Grande gentiane")).toBeTruthy();
        expect(screen.getByText("Gentiana lutea")).toBeTruthy();
        expect(screen.getByText("92 %")).toBeTruthy();
        // The two next leads, not the species found again.
        expect(
            screen.getByText(
                "Autres pistes : Veratrum album · 5 %, Gentiane ponctuée · 2 %",
            ),
        ).toBeTruthy();
    });

    it("shows the best lead when the AI abstains", () => {
        renderCard({
            identification: identification({
                species: null,
                common_name: null,
                abstained: true,
                abstain_reason: "low confidence",
                alternatives: [
                    {
                        species: "Veratrum album",
                        common_name: "Vérâtre blanc",
                        score: 0.41,
                    },
                ],
            }),
        });

        expect(screen.getByText("Non reconnue")).toBeTruthy();
        expect(screen.getByText("Veratrum album")).toBeTruthy();
        expect(
            screen.getByText("Piste : Vérâtre blanc (41 %)"),
        ).toBeTruthy();
        expect(screen.queryByText(/Autres pistes/)).toBeNull();
    });

    it("says it wasn't recognized, without a lead", () => {
        renderCard({
            identification: identification({
                species: null,
                abstained: true,
                alternatives: [],
            }),
        });

        expect(screen.getByText("Non reconnue")).toBeTruthy();
        expect(screen.queryByText(/Piste/)).toBeNull();
    });

    it("says when the identification is unavailable", () => {
        renderCard({ identification: null });

        expect(screen.getByText("Identification indisponible")).toBeTruthy();
        expect(screen.queryByText(/%/)).toBeNull();
    });

    it("opens the photo in large with what was found, then closes it", () => {
        renderCard();

        fireEvent.press(
            screen.getByRole("imagebutton", { name: "Agrandir la photo" }),
        );
        expect(screen.getByText("Grande gentiane (92 %)")).toBeTruthy();

        fireEvent.press(screen.getByRole("button", { name: "Fermer" }));
        expect(screen.queryByText("Grande gentiane (92 %)")).toBeNull();
    });
});
