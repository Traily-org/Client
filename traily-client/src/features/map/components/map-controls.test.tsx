import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { BackHandler, Pressable, Text } from "react-native";

import { MapControls, type SearchResultsContext } from "./map-controls";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));

const PLACEHOLDER = "Rechercher un sentier, une espèce…";

function renderSearchResults({
    query,
    closeSearch,
    focusCount,
}: SearchResultsContext) {
    return (
        <Pressable accessibilityRole="button" onPress={closeSearch}>
            <Text>{`results:${query}`}</Text>
            <Text>{`focus:${focusCount}`}</Text>
        </Pressable>
    );
}

function openSearch() {
    fireEvent(screen.getByPlaceholderText(PLACEHOLDER), "focus");
}

function expectSearchClosed() {
    expect(screen.getByRole("button", { name: "Rechercher" })).toBeTruthy();
    expect(
        screen.queryByRole("button", { name: "Fermer la recherche" }),
    ).toBeNull();
}

describe("MapControls", () => {
    beforeEach(() => {
        mockPush.mockClear();
        render(<MapControls renderSearchResults={renderSearchResults} />);
    });

    it("opens the search on focus and shows results for the typed query", () => {
        expect(screen.queryByText(/^results:/)).toBeNull();
        openSearch();
        expect(
            screen.getByRole("button", { name: "Fermer la recherche" }),
        ).toBeTruthy();
        expect(screen.getByText("focus:1")).toBeTruthy();

        fireEvent.changeText(screen.getByPlaceholderText(PLACEHOLDER), "lac");
        expect(screen.getByText("results:lac")).toBeTruthy();
    });

    it("clears the query from the clear button", () => {
        openSearch();
        fireEvent.changeText(screen.getByPlaceholderText(PLACEHOLDER), "lac");
        fireEvent.press(
            screen.getByRole("button", { name: "Effacer la recherche" }),
        );
        expect(screen.getByText("results:")).toBeTruthy();
        expect(
            screen.queryByRole("button", { name: "Effacer la recherche" }),
        ).toBeNull();
    });

    it("closes the search from the back arrow, a picked result or Android back", () => {
        openSearch();
        fireEvent.press(
            screen.getByRole("button", { name: "Fermer la recherche" }),
        );
        expectSearchClosed();

        openSearch();
        fireEvent.press(screen.getByText(/^results:/));
        expectSearchClosed();

        const addListener = jest.spyOn(BackHandler, "addEventListener");
        openSearch();
        const onBack = addListener.mock.calls.at(-1)?.[1];
        act(() => {
            expect(onBack?.({ type: "hardwareBackPress", timeStamp: 0 })).toBe(
                true,
            );
        });
        expectSearchClosed();
        addListener.mockRestore();
    });

    it("navigates from the corner and settings buttons", () => {
        fireEvent.press(screen.getByRole("button", { name: "Équipe" }));
        fireEvent.press(screen.getByRole("button", { name: "Profil" }));
        fireEvent.press(screen.getByRole("button", { name: "Paramètres" }));
        expect(mockPush.mock.calls).toEqual([
            ["/team"],
            ["/profile"],
            ["/settings"],
        ]);
    });
});
