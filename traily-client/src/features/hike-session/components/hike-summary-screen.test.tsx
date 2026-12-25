import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { syncEngine } from "@/lib/sync";

import {
    discardHike,
    endHike,
    getHikeSession,
    recordFix,
    selectHikeTrail,
    startHike,
} from "../services/hike-session";
import { offsetBy } from "../services/polyline";
import type { LngLat } from "../types";
import { HikeSummaryScreen } from "./hike-summary-screen";

const mockRouter = { dismissTo: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("@/lib/sync", () => ({
    ...jest.requireActual("@/lib/sync"),
    syncEngine: { enqueue: jest.fn() },
}));

const TRAIL = {
    id: "semnoz",
    name: "Tour du Semnoz",
    distanceKm: 2,
    elevationGainM: 620,
};
const START: LngLat = [6.1, 45.9];
const ROUTE = [START, offsetBy(START, 0, 2000)];
const MINUTE = 60_000;

function hike(fixes: number) {
    selectHikeTrail(TRAIL);
    startHike(0);
    for (let i = 0; i < fixes; i++) {
        const fix = { accuracyM: 5, timestamp: i * MINUTE, altitudeM: 900 };
        recordFix({ ...fix, lngLat: offsetBy(START, 0, i * 60) }, ROUTE);
    }
    endHike(64 * MINUTE);
}

async function press(name: string) {
    await act(async () => {
        fireEvent.press(screen.getByRole("button", { name }));
    });
}

describe("HikeSummaryScreen", () => {
    beforeEach(() => {
        discardHike();
        mockRouter.dismissTo.mockClear();
        jest.mocked(syncEngine.enqueue).mockReset().mockResolvedValue(true);
    });

    it("sums the hike up", () => {
        hike(6);
        render(<HikeSummaryScreen />);
        expect(screen.getByText("Tour du Semnoz")).toBeTruthy();
        expect(screen.getByText("0,3 km")).toBeTruthy();
        expect(screen.getByText("1:04:00")).toBeTruthy();
        expect(screen.getAllByText("0 m")).toHaveLength(2);
        expect(screen.queryByText(/Pas de tracé/)).toBeNull();
    });

    it("tells when the GPS gave nothing", () => {
        hike(0);
        render(<HikeSummaryScreen />);
        expect(screen.getByText(/Pas de tracé/)).toBeTruthy();
        expect(screen.getAllByText("–")).toHaveLength(2);
    });

    it("saves the hike with its note, private by default", async () => {
        hike(6);
        const { id } = getHikeSession();
        render(<HikeSummaryScreen />);
        fireEvent.changeText(screen.getByLabelText("Note"), "Belle vue");
        await press("Sauvegarder");

        expect(syncEngine.enqueue).toHaveBeenCalledWith(
            expect.objectContaining({
                id: `${id}:finish`,
                payload: {
                    hikeId: id,
                    body: expect.objectContaining({
                        note: "Belle vue",
                        visibility: "private",
                    }),
                },
            }),
        );
        expect(getHikeSession().status).toBe("idle");
        expect(mockRouter.dismissTo).toHaveBeenCalledWith("/");
    });

    it("makes the hike public when asked to", async () => {
        hike(6);
        render(<HikeSummaryScreen />);
        fireEvent.press(screen.getByRole("radio", { name: "Publique" }));
        await press("Sauvegarder");
        expect(jest.mocked(syncEngine.enqueue).mock.calls[0][0]).toMatchObject({
            payload: { body: { visibility: "public" } },
        });
    });

    it("keeps the hike when it can't be queued", async () => {
        jest.mocked(syncEngine.enqueue).mockRejectedValueOnce(
            new Error("full"),
        );
        hike(6);
        render(<HikeSummaryScreen />);
        await press("Sauvegarder");
        expect(screen.getByRole("alert")).toHaveTextContent(/Réessaie/);
        expect(getHikeSession().status).toBe("ended");

        jest.mocked(syncEngine.enqueue).mockResolvedValueOnce(false);
        await press("Sauvegarder");
        expect(screen.getByRole("alert")).toHaveTextContent(/Connecte-toi/);
        expect(getHikeSession().status).toBe("ended");
        expect(mockRouter.dismissTo).not.toHaveBeenCalled();
    });

    it("asks before deleting the hike", async () => {
        hike(6);
        const { id } = getHikeSession();
        render(<HikeSummaryScreen />);
        await press("Supprimer la randonnée");
        await press("Annuler");
        expect(syncEngine.enqueue).not.toHaveBeenCalled();

        await press("Supprimer la randonnée");
        await press("Supprimer");
        expect(syncEngine.enqueue).toHaveBeenCalledWith(
            expect.objectContaining({
                id: `${id}:delete`,
                dependsOn: `${id}:start`,
            }),
        );
        expect(getHikeSession().status).toBe("idle");
    });

    it("deletes the hike even when nobody is signed in", async () => {
        jest.mocked(syncEngine.enqueue).mockResolvedValueOnce(false);
        hike(6);
        render(<HikeSummaryScreen />);
        await press("Supprimer la randonnée");
        await press("Supprimer");
        expect(getHikeSession().status).toBe("idle");
    });

    it("goes back to the map without an ended hike", () => {
        render(<HikeSummaryScreen />);
        expect(mockRouter.dismissTo).toHaveBeenCalledWith("/");
    });
});
