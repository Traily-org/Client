import { act, fireEvent, render, screen } from "@testing-library/react-native";

import {
    endHike,
    getHikeSession,
    recordFix,
    selectHikeTrail,
    startHike,
} from "../services/hike-session";
import type { LngLat } from "../types";
import { HikeStatusCard } from "./hike-status-card";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));

const TRAIL = {
    id: "semnoz",
    name: "Tour du Semnoz",
    distanceKm: 2,
    elevationGainM: 620,
};
const MINUTE = 60_000;

function press(name: string | RegExp) {
    fireEvent.press(screen.getByRole("button", { name }));
}

function startAndRender() {
    selectHikeTrail(TRAIL);
    startHike(Date.now());
    render(<HikeStatusCard />);
}

describe("HikeStatusCard", () => {
    beforeEach(() => {
        endHike();
        mockPush.mockClear();
        jest.useFakeTimers({ now: 0 });
    });
    afterEach(() => jest.useRealTimers());

    it("stays hidden without a trail", () => {
        render(<HikeStatusCard />);
        expect(screen.toJSON()).toBeNull();
    });

    it("shows time and distance in the compact pill and ticks every second", () => {
        startAndRender();
        expect(
            screen.getByRole("button", {
                name: "Randonnée en cours, 0:00, 0,0 km. Afficher les détails",
            }),
        ).toBeTruthy();
        act(() => jest.advanceTimersByTime(90_000));
        expect(
            screen.getByRole("button", {
                name: "Randonnée en cours, 1:30, 0,0 km. Afficher les détails",
            }),
        ).toBeTruthy();
    });

    it("pauses and resumes from the details, then folds them back", () => {
        startAndRender();
        press(/Afficher les détails$/);
        press("Pause");
        expect(screen.getByText("En pause")).toBeTruthy();
        expect(getHikeSession().status).toBe("paused");
        press("Reprendre");
        expect(getHikeSession().status).toBe("running");

        press(/Masquer les détails$/);
        expect(
            screen.getByRole("button", { name: /Afficher les détails$/ }),
        ).toBeTruthy();
    });

    it("asks before ending, then opens the summary", () => {
        startAndRender();
        press(/Afficher les détails$/);
        press("Terminer la randonnée");
        expect(screen.getByText("Terminer la randonnée ?")).toBeTruthy();
        press("Annuler");
        expect(getHikeSession().status).toBe("running");

        press("Terminer la randonnée");
        press("Terminer");
        expect(getHikeSession().status).toBe("idle");
        expect(mockPush).toHaveBeenCalledWith("/hike-summary");
    });

    it("lets the user drop the trail before starting", () => {
        selectHikeTrail(TRAIL);
        render(<HikeStatusCard />);
        press(/Afficher les détails$/);
        expect(screen.getByText("Prête à partir")).toBeTruthy();
        press("Retirer ce sentier");
        expect(getHikeSession().trail).toBeNull();
        expect(screen.toJSON()).toBeNull();
    });

    it("warns while the walker is off the route, with how far", () => {
        // A route due north; the walker heads east, away from it.
        const route: LngLat[] = [
            [6.1, 45.8],
            [6.1, 45.81],
        ];
        startAndRender();
        act(() => {
            [0, 0.001, 0.002, 0.003].forEach((east, index) =>
                recordFix(
                    {
                        lngLat: [6.1 + east, 45.8],
                        accuracyM: 5,
                        timestamp: (index + 1) * MINUTE,
                    },
                    route,
                ),
            );
        });
        expect(
            screen.getByText(/^Hors tracé · \d+ m · sentier (au|à l’)/),
        ).toBeTruthy();
        expect(
            screen.getByRole("button", {
                name: /hors tracé à \d+ m\. Afficher/,
            }),
        ).toBeTruthy();
    });
});
