import { fireEvent, render, screen } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";

import type { Trail } from "../types";
import { TrailCard } from "./trail-card";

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

describe("TrailCard", () => {
    it("shows the name, difficulty and figures", () => {
        render(<TrailCard trail={TRAIL} onPress={jest.fn()} />);

        for (const text of [
            "Tour du Semnoz",
            "8,4 km",
            "620 m",
            "3 h 10",
            "Moyen",
        ]) {
            expect(screen.getByText(text)).toBeTruthy();
        }
        // Left to the trail sheet.
        expect(screen.queryByText("Annecy")).toBeNull();
    });

    it("leaves the duration out when the trail has none", () => {
        render(
            <TrailCard
                trail={{ ...TRAIL, durationMin: null }}
                onPress={jest.fn()}
            />,
        );
        expect(screen.queryByText("3 h 10")).toBeNull();
    });

    it("reads everything in one label, and opens without a haptic tick", () => {
        const onPress = jest.fn();
        render(<TrailCard trail={TRAIL} onPress={onPress} />);

        const card = screen.getByRole("button");
        expect(card).toHaveProp(
            "accessibilityLabel",
            "Tour du Semnoz, difficulté moyen, 8,4 km, 620 m de dénivelé positif, 3 h 10",
        );
        fireEvent(card, "pressIn");
        fireEvent.press(card);
        expect(onPress).toHaveBeenCalled();
        expect(Haptics.impactAsync).not.toHaveBeenCalled();
    });
});
