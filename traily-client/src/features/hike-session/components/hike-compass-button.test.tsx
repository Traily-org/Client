import { fireEvent, render, screen } from "@testing-library/react-native";

import { HikeCompassButton } from "./hike-compass-button";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));

const BEARING = { get: () => 0, set: jest.fn() } as never;

function renderCompass(
    props: Partial<Parameters<typeof HikeCompassButton>[0]> = {},
) {
    const onPress = jest.fn();
    render(
        <HikeCompassButton
            orientation="heading"
            following
            bearing={BEARING}
            onPress={onPress}
            {...props}
        />,
    );
    return onPress;
}

function compass() {
    return screen.getByRole("button", { name: /^Boussole/ });
}

describe("HikeCompassButton", () => {
    it("says what a touch does, and does it", () => {
        const onPress = renderCompass();
        expect(compass()).toHaveProp(
            "accessibilityLabel",
            "Boussole, carte dans le sens de la marche",
        );
        expect(compass()).toHaveProp(
            "accessibilityHint",
            "Met la carte nord en haut.",
        );
        fireEvent.press(compass());
        expect(onPress).toHaveBeenCalled();
    });

    it("offers to follow again in the last orientation once moved by hand", () => {
        renderCompass({ orientation: "north", following: false });
        expect(compass()).toHaveProp(
            "accessibilityHint",
            "Reprend le suivi, carte nord en haut.",
        );
    });

    it("turns the map north up outside a running hike", () => {
        const onPress = renderCompass({ orientation: null });
        expect(compass()).toHaveProp("accessibilityLabel", "Boussole");
        expect(compass()).toHaveProp(
            "accessibilityHint",
            "Met la carte nord en haut.",
        );
        fireEvent.press(compass());
        expect(onPress).toHaveBeenCalled();
    });
});
