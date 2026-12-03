import { fireEvent, render, screen } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";

import type { Trail } from "../types";
import { TrailPreviewCard } from "./trail-preview-card";

jest.mock("expo-haptics", () => ({
    impactAsync: jest.fn(),
    ImpactFeedbackStyle: { Light: "light", Medium: "medium" },
}));

const TRAIL: Trail = {
    id: "semnoz",
    name: "Tour du Semnoz",
    location: "Annecy",
    distanceKm: 8.4,
    elevationGainM: 620,
    durationMin: 190,
    difficulty: "moderate",
    sketch: [
        [0, 0],
        [1, 1],
    ],
    cover: { url: "https://example.com/semnoz.jpg" },
};

describe("TrailPreviewCard", () => {
    it("shows the name, difficulty and figures with their labels", () => {
        render(<TrailPreviewCard trail={TRAIL} onPress={jest.fn()} />);

        for (const text of [
            "Tour du Semnoz",
            "Moyen",
            "8,4 km",
            "Distance",
            "620 m",
            "Dénivelé",
            "3 h 10",
            "Durée",
        ]) {
            expect(screen.getByText(text)).toBeTruthy();
        }
        // The map already shows where the trail is.
        expect(screen.queryByText("Annecy")).toBeNull();
    });

    it("leaves the duration out when the trail has none", () => {
        render(
            <TrailPreviewCard
                trail={{ ...TRAIL, durationMin: null }}
                onPress={jest.fn()}
            />,
        );
        expect(screen.queryByText("Durée")).toBeNull();
    });

    it("reads everything in one label, and opens without a haptic tick", () => {
        const onPress = jest.fn();
        render(<TrailPreviewCard trail={TRAIL} onPress={onPress} />);

        const card = screen.getByRole("button");
        expect(card).toHaveProp(
            "accessibilityLabel",
            "Tour du Semnoz, Moyen, 8,4 km, 620 m de dénivelé positif, 3 h 10",
        );
        fireEvent(card, "pressIn");
        fireEvent.press(card);
        expect(onPress).toHaveBeenCalled();
        expect(Haptics.impactAsync).not.toHaveBeenCalled();
    });
});
