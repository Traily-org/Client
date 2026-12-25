import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { apiClient } from "@/lib/api";

import { REFRESH_MS } from "../hooks/use-collection";
import {
    createFakeCollectionServer,
    speciesDto,
} from "../testing/fake-collection-server";
import { BESTIARY } from "./collection-kinds";
import { CollectionScreen } from "./collection-screen";

const mockPush = jest.fn();
jest.mock("expo-router", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    return {
        Stack: { Screen: () => null },
        useRouter: () => ({ push: mockPush }),
        // Always focused.
        useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
    };
});
jest.mock("@/lib/api", () => ({ apiClient: { request: jest.fn() } }));

describe("CollectionScreen", () => {
    let server: ReturnType<typeof createFakeCollectionServer>;

    beforeEach(() => {
        jest.useFakeTimers();
        mockPush.mockClear();
        server = createFakeCollectionServer([
            speciesDto("fox", "fauna", {
                common_name: "Renard roux",
                image_url: "https://img.test/fox.jpg",
            }),
            speciesDto("ibex", "fauna", {
                common_name: "Bouquetin",
                rarity: "rare",
            }),
            speciesDto("bee", "insect", { common_name: "Abeille" }),
            speciesDto("apollo", "insect", { common_name: "Apollon" }),
            speciesDto("daisy", "flora", { common_name: "Pâquerette" }),
        ]);
        jest.mocked(apiClient.request).mockImplementation(
            server.request as typeof apiClient.request,
        );
    });
    afterEach(() => jest.useRealTimers());

    const settle = () => act(() => jest.advanceTimersByTimeAsync(0));

    async function open() {
        render(<CollectionScreen kind={BESTIARY} />);
        await settle();
    }

    it("shows the fauna and insects, found or not, with the progress", async () => {
        server.observe("fox", "validated");
        await open();

        expect(screen.getByText("25 %")).toBeTruthy();
        expect(screen.getByText("1 / 4 espèces")).toBeTruthy();
        expect(screen.queryByText("Pâquerette")).toBeNull();
        expect(
            screen.getByRole("button", {
                name: "Bouquetin, rare, à découvrir",
            }),
        ).toBeDisabled();

        fireEvent.press(
            screen.getByRole("button", {
                name: "Renard roux, commune, découverte",
            }),
        );
        expect(mockPush).toHaveBeenCalledWith({
            pathname: "/species/[speciesId]",
            params: { speciesId: "fox" },
        });
    });

    it("shows a validation in less than a minute", async () => {
        server.observe("bee", "pending");
        await open();
        expect(screen.getByText("0 %")).toBeTruthy();
        expect(
            screen.getByRole("button", { name: /Abeille.*en attente/ }),
        ).toBeTruthy();

        server.observe("bee", "validated");
        await act(() => jest.advanceTimersByTimeAsync(REFRESH_MS));
        expect(REFRESH_MS).toBeLessThan(60_000);
        expect(screen.getByText("25 %")).toBeTruthy();
        // The reference list is not asked again.
        expect(
            server.requests.filter((path) => path.startsWith("/species")),
        ).toHaveLength(2);
    });

    it("filters and sorts the species", async () => {
        server.observe("fox", "validated");
        await open();
        fireEvent.press(screen.getByRole("radio", { name: "Insectes" }));
        expect(screen.getByText("Abeille")).toBeTruthy();
        expect(screen.queryByText("Bouquetin")).toBeNull();

        fireEvent.press(screen.getByRole("radio", { name: "Découvertes" }));
        expect(
            screen.getByText("Aucune espèce ne correspond à ces filtres."),
        ).toBeTruthy();
        // The progress is the whole collection's, whatever the filters.
        expect(screen.getByText("1 / 4 espèces")).toBeTruthy();

        fireEvent.press(screen.getByRole("radio", { name: "Tout" }));
        fireEvent.press(screen.getByRole("radio", { name: "Toutes" }));
        fireEvent.press(screen.getByRole("radio", { name: "Rareté" }));
        expect(
            screen
                .getAllByRole("button")
                .map((card) => card.props.accessibilityLabel)[0],
        ).toMatch(/^Bouquetin/);
    });

    it("offers to try again when the first load fails", async () => {
        server.setOffline(true);
        await open();
        server.setOffline(false);
        fireEvent.press(screen.getByRole("button", { name: "Réessayer" }));
        await settle();
        expect(screen.getByText("Renard roux")).toBeTruthy();
    });

    it("keeps the collection shown when an update fails", async () => {
        await open();
        server.setOffline(true);
        await act(() => jest.advanceTimersByTimeAsync(REFRESH_MS));
        expect(screen.getByRole("alert")).toBeTruthy();
        expect(screen.getByText("Renard roux")).toBeTruthy();
    });

    it("stops asking once closed", async () => {
        await open();
        const count = server.requests.length;
        screen.unmount();
        await jest.advanceTimersByTimeAsync(3 * REFRESH_MS);
        expect(server.requests).toHaveLength(count);
    });

    it("says so when the reference list is empty", async () => {
        const empty = createFakeCollectionServer([]);
        jest.mocked(apiClient.request).mockImplementation(
            empty.request as typeof apiClient.request,
        );
        await open();
        expect(
            screen.getByText(/Aucune espèce dans le référentiel/),
        ).toBeTruthy();
        expect(screen.getByText("0 %")).toBeTruthy();
    });
});
