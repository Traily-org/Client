import {
    act,
    fireEvent,
    render,
    screen,
    within,
} from "@testing-library/react-native";

import { TrailResults } from "./trail-results";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));

const SEMNOZ = "Tour du Semnoz par le Crêt de Châtillon";
/** The card reads its figures after the name. */
const SEMNOZ_CARD = new RegExp(`^${SEMNOZ}, `);

// The sheet slides in and out with Reanimated timings.
// Async, for the route map of the sheet to settle its style request too.
async function finishAnimations() {
    await act(async () => jest.runAllTimers());
}

async function openSemnozSheet(
    props: Partial<Parameters<typeof TrailResults>[0]>,
) {
    render(<TrailResults query="semnoz" {...props} />);
    fireEvent.press(screen.getByRole("button", { name: SEMNOZ_CARD }));
    await finishAnimations();
}

describe("TrailResults", () => {
    beforeEach(() => {
        jest.useFakeTimers();
        mockPush.mockClear();
    });
    afterEach(() => jest.useRealTimers());

    it("recommends every trail while the query is empty", () => {
        render(<TrailResults query="" />);
        expect(screen.getByText("Recommandé")).toBeTruthy();
        expect(screen.getAllByRole("button")).toHaveLength(7);
    });

    it("shows the matching trails with their figures in French", () => {
        const { rerender } = render(<TrailResults query="semnoz" />);
        expect(screen.getByText("Résultats")).toBeTruthy();
        for (const figure of ["11,2 km", "620 m", "4 h"]) {
            expect(screen.getByText(figure)).toBeTruthy();
        }

        rerender(<TrailResults query="angon" />);
        for (const figure of ["3,2 km", "140 m", "1 h 15"]) {
            expect(screen.getByText(figure)).toBeTruthy();
        }
    });

    it("says when nothing matches", () => {
        render(<TrailResults query=" chamonix " />);
        expect(
            screen.getByText("Aucun sentier ne correspond à « chamonix »."),
        ).toBeTruthy();
    });

    it("opens the touched trail's sheet and picks it for the hike", async () => {
        const onSelectTrail = jest.fn();
        await openSemnozSheet({ onSelectTrail });

        expect(screen.getByRole("header", { name: SEMNOZ })).toBeTruthy();
        fireEvent.press(
            screen.getByRole("button", { name: "Choisir cette randonnée" }),
        );
        expect(onSelectTrail).toHaveBeenCalledWith(
            expect.objectContaining({ id: "semnoz" }),
        );
    });

    it("tells whether the trail is already picked or locked by a hike", async () => {
        const { rerender } = render(
            <TrailResults query="semnoz" selectedTrailId="semnoz" />,
        );
        fireEvent.press(screen.getByRole("button", { name: SEMNOZ_CARD }));
        await finishAnimations();
        expect(
            screen.getByRole("button", { name: "Randonnée choisie" }),
        ).toBeTruthy();

        rerender(<TrailResults query="semnoz" selectionLocked />);
        expect(
            screen.getByRole("button", {
                name: "Randonnée en cours",
                disabled: true,
            }),
        ).toBeTruthy();
    });

    it("closes the sheet from its cross and shows the results again", async () => {
        await openSemnozSheet({});
        fireEvent.press(screen.getByRole("button", { name: "Fermer" }));
        await finishAnimations();
        expect(screen.queryByRole("header", { name: SEMNOZ })).toBeNull();
        expect(screen.getByRole("button", { name: SEMNOZ_CARD })).toBeTruthy();
    });

    it("closes the sheet when the search field gets the focus again", async () => {
        const { rerender } = render(
            <TrailResults query="semnoz" searchFocusCount={1} />,
        );
        fireEvent.press(screen.getByRole("button", { name: SEMNOZ_CARD }));
        await finishAnimations();
        rerender(<TrailResults query="semnoz" searchFocusCount={2} />);
        await finishAnimations();
        expect(screen.queryByRole("header", { name: SEMNOZ })).toBeNull();
    });

    it("stars the trail from its sheet", async () => {
        await openSemnozSheet({});
        fireEvent.press(
            screen.getByRole("button", { name: "Ajouter aux favoris" }),
        );
        expect(
            screen.getByRole("button", {
                name: "Retirer des favoris",
                selected: true,
            }),
        ).toBeTruthy();
        // Leave the shared favorites as they were.
        fireEvent.press(
            screen.getByRole("button", { name: "Retirer des favoris" }),
        );
    });

    it("opens the creator's profile and the photos in large", async () => {
        await openSemnozSheet({});
        fireEvent.press(
            screen.getByRole("link", {
                name: "Créé par Camille Rey, voir son profil",
            }),
        );
        expect(mockPush).toHaveBeenCalledWith({
            pathname: "/user/[userId]",
            params: { userId: "camille-rey" },
        });

        fireEvent.press(
            screen.getByRole("imagebutton", {
                name: `Agrandir la photo : ${SEMNOZ}`,
            }),
        );
        const preview = screen.getByRole("button", { name: "Fermer l’aperçu" });
        expect(within(preview).getByLabelText(SEMNOZ)).toBeTruthy();
        fireEvent.press(preview);
        expect(
            screen.queryByRole("button", { name: "Fermer l’aperçu" }),
        ).toBeNull();
    });
});
