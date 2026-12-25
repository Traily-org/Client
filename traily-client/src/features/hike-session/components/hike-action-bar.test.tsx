import { act, fireEvent, render, screen } from "@testing-library/react-native";

import {
    discardHike,
    getHikeSession,
    selectHikeTrail,
} from "../services/hike-session";
import { HikeActionBar } from "./hike-action-bar";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));

const TRAIL = {
    id: "semnoz",
    name: "Tour du Semnoz",
    distanceKm: 2,
    elevationGainM: 620,
};

describe("HikeActionBar", () => {
    beforeEach(() => {
        discardHike();
        mockPush.mockClear();
    });

    it("stays hidden until a trail is picked", () => {
        render(<HikeActionBar cornerButtonSize={92} />);
        expect(screen.toJSON()).toBeNull();
        act(() => selectHikeTrail(TRAIL));
        expect(
            screen.getByRole("button", { name: "Démarrer la randonnée" }),
        ).toBeTruthy();
    });

    it("starts the hike, then offers the camera", () => {
        selectHikeTrail(TRAIL);
        render(<HikeActionBar cornerButtonSize={92} />);
        fireEvent.press(
            screen.getByRole("button", { name: "Démarrer la randonnée" }),
        );
        expect(getHikeSession().status).toBe("running");

        fireEvent.press(
            screen.getByRole("button", { name: "Prendre une photo" }),
        );
        expect(mockPush).toHaveBeenCalledWith("/capture");
    });
});
