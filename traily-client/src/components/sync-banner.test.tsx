import { fireEvent, render, screen } from "@testing-library/react-native";

import { useIsOffline } from "@/hooks/use-is-offline";
import { syncEngine, useSyncStatus } from "@/lib/sync";

import { SyncBanner } from "./sync-banner";

jest.mock("@/hooks/use-is-offline", () => ({ useIsOffline: jest.fn() }));
jest.mock("@/lib/sync", () => ({
    syncEngine: { retryNow: jest.fn() },
    useSyncStatus: jest.fn(),
}));

function show(offline: boolean, pending: number, failed: number) {
    jest.mocked(useIsOffline).mockReturnValue(offline);
    jest.mocked(useSyncStatus).mockReturnValue({ pending, failed });
    render(<SyncBanner />);
}

describe("SyncBanner", () => {
    it("shows nothing online while everything goes through", () => {
        show(false, 2, 0);
        expect(screen.toJSON()).toBeNull();
    });

    it.each([
        [0, "Hors ligne"],
        [1, "Hors ligne · 1 envoi en attente"],
        [3, "Hors ligne · 3 envois en attente"],
    ])("tells the app is offline with %i waiting", (pending, text) => {
        show(true, pending, 0);
        expect(screen.getByText(text)).toBeTruthy();
        expect(screen.queryByRole("button")).toBeNull();
    });

    it("offers to send again what was refused", () => {
        show(false, 0, 1);
        expect(screen.queryByText(/Hors ligne/)).toBeNull();
        fireEvent.press(
            screen.getByRole("button", {
                name: "1 envoi en échec · Réessayer",
            }),
        );
        expect(syncEngine.retryNow).toHaveBeenCalledTimes(1);
    });

    it("shows both", () => {
        show(true, 1, 2);
        expect(
            screen.getByText("Hors ligne · 1 envoi en attente"),
        ).toBeTruthy();
        expect(screen.getByText("2 envois en échec · Réessayer")).toBeTruthy();
    });
});
