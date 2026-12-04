import { act, renderHook } from "@testing-library/react-native";

import { syncEngine } from "@/lib/sync";

import { listPendingPhotos, type OutboxPhoto } from "../services/photo-outbox";
import { addSentPhoto } from "../services/sent-photos";
import { usePhotoOutbox } from "./use-photo-outbox";

jest.mock("../services/photo-outbox", () => ({
    listPendingPhotos: jest.fn(),
    pickTestPhotos: jest.fn(),
}));
jest.mock("../services/photo-sync", () => ({
    enqueuePendingPhotos: async () => {},
    enqueuePhotos: async () => {},
}));
jest.mock("@/lib/sync", () => ({
    syncEngine: { retryNow: jest.fn(), getStatus: jest.fn() },
}));

describe("report of the photos sent by hand", () => {
    /** Presses "Envoyer": `send` is what the queue does meanwhile. */
    async function report(left: number, send = () => {}) {
        jest.mocked(syncEngine.retryNow).mockImplementation(async () => send());
        jest.mocked(syncEngine.getStatus).mockReturnValue({
            pending: left,
            failed: 0,
        });
        const { result } = renderHook(() => usePhotoOutbox());
        await act(() => result.current.sendPhotos());
        return result.current.lastReport;
    }

    beforeEach(() => {
        // Another account's photo: it waits for its owner.
        jest.mocked(listPendingPhotos).mockReturnValue([
            { name: "theirs.jpg" } as OutboxPhoto,
        ]);
    });

    it("counts the photos left for this account only", async () => {
        expect(await report(2)).toBe("2 en échec, gardée(s)");
    });

    it("says nothing once everything is sent", async () => {
        const send = () =>
            addSentPhoto({ photoUri: "file:///a.jpg", identification: null });

        expect(await report(0, send)).toBeNull();
    });

    it("tells when there is nothing to send", async () => {
        expect(await report(0)).toBe("Rien à envoyer");
    });
});
