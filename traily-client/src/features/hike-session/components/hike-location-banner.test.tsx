import { fireEvent, render, screen } from "@testing-library/react-native";
import { Linking } from "react-native";

import {
    hikeLocation,
    type HikeLocationStatus,
} from "../services/hike-location";
import { HikeLocationBanner } from "./hike-location-banner";

function renderWith(status: HikeLocationStatus) {
    jest.spyOn(hikeLocation, "getStatus").mockReturnValue(status);
    render(<HikeLocationBanner />);
}

describe("HikeLocationBanner", () => {
    afterEach(() => jest.restoreAllMocks());

    it.each<HikeLocationStatus>(["off", "starting", "tracking"])(
        "shows nothing when %s",
        (status) => {
            renderWith(status);
            expect(screen.toJSON()).toBeNull();
        },
    );

    it("tells the signal is being searched, with nothing to do", () => {
        renderWith("searching");
        expect(screen.getByText("Recherche du signal GPS…")).toBeTruthy();
        expect(screen.queryByRole("button")).toBeNull();
    });

    it.each<[HikeLocationStatus, string]>([
        ["denied", "Autoriser"],
        ["disabled", "Réessayer"],
        ["failed", "Réessayer"],
    ])("lets the user try again when %s", (status, label) => {
        const retry = jest.spyOn(hikeLocation, "retry").mockReturnValue();
        renderWith(status);
        fireEvent.press(screen.getByRole("button", { name: label }));
        expect(retry).toHaveBeenCalled();
    });

    it.each<HikeLocationStatus>(["blocked", "approximate"])(
        "opens the phone's settings when %s",
        (status) => {
            const open = jest
                .spyOn(Linking, "openSettings")
                .mockResolvedValue();
            renderWith(status);
            fireEvent.press(screen.getByRole("button", { name: "Réglages" }));
            expect(open).toHaveBeenCalled();
        },
    );
});
