import { fireEvent, render, screen } from "@testing-library/react-native";
import { Linking } from "react-native";

import { TrailheadDirectionsSheet } from "./trailhead-directions-sheet";

const TRAILHEAD = {
    name: "Tour du Semnoz",
    lngLat: [6.12, 45.8] as [number, number],
};

describe("TrailheadDirectionsSheet", () => {
    afterEach(() => jest.restoreAllMocks());

    it("shows nothing until opened", () => {
        render(
            <TrailheadDirectionsSheet
                visible={false}
                trailhead={TRAILHEAD}
                onClose={jest.fn()}
            />,
        );
        expect(screen.queryByText("Aller au départ")).toBeNull();
    });

    it("opens the chosen app on the trailhead, then closes", async () => {
        const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
        const onClose = jest.fn();
        render(
            <TrailheadDirectionsSheet
                visible
                trailhead={TRAILHEAD}
                onClose={onClose}
            />,
        );
        expect(screen.getByText("Tour du Semnoz")).toBeTruthy();

        fireEvent.press(screen.getByRole("button", { name: "Waze" }));
        await screen.findByText("Tour du Semnoz");
        expect(openURL).toHaveBeenCalledWith(
            "https://waze.com/ul?ll=45.800000%2C6.120000&navigate=yes",
        );
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("stays open and says so when the app can't open", async () => {
        jest.spyOn(Linking, "openURL").mockRejectedValue(new Error("no app"));
        const onClose = jest.fn();
        render(
            <TrailheadDirectionsSheet
                visible
                trailhead={TRAILHEAD}
                onClose={onClose}
            />,
        );
        fireEvent.press(screen.getByRole("button", { name: "Google Maps" }));
        expect(await screen.findByRole("alert")).toBeTruthy();
        expect(onClose).not.toHaveBeenCalled();
    });
});
