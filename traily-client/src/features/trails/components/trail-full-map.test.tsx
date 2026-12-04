import { fireEvent, render, screen } from "@testing-library/react-native";

import { TrailFullMap } from "./trail-full-map";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));

describe("TrailFullMap", () => {
    it("shows the route on the whole screen and closes", () => {
        const onClose = jest.fn();
        render(<TrailFullMap trailId="semnoz" onClose={onClose} />);
        expect(screen.getByTestId("mapbox-mapview")).toBeTruthy();

        fireEvent.press(
            screen.getByRole("button", { name: "Fermer la carte" }),
        );
        expect(onClose).toHaveBeenCalled();
    });
});
