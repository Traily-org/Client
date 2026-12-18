import { act, renderHook } from "@testing-library/react-native";

import { syncEngine } from "@/lib/sync";

import {
    listPendingPhotos,
    type OutboxPhoto,
    pickTestPhotos,
} from "../services/photo-outbox";
import { enqueuePhotos } from "../services/photo-sync";
import { addSentPhoto } from "../services/sent-photos";
import { usePhotoOutbox } from "./use-photo-outbox";

jest.mock("../services/photo-outbox", () => ({
    listPendingPhotos: jest.fn(),
    pickTestPhotos: jest.fn(),
}));
jest.mock("../services/photo-sync", () => ({
    enqueuePendingPhotos: async () => {},
    enqueuePhotos: jest.fn(async () => {}),
}));
jest.mock("@/lib/sync", () => ({
    syncEngine: { retryNow: jest.fn(), getStatus: jest.fn() },
}));

function pending(count: number) {
    jest.mocked(listPendingPhotos).mockReturnValue(
        Array.from({ length: count }, (_, i) => ({
            name: `${i}.jpg`,
        })) as OutboxPhoto[],
    );
}

describe("usePhotoOutbox", () => {
    beforeEach(() => {
        jest.mocked(pickTestPhotos).mockReset();
        jest.mocked(enqueuePhotos).mockClear();
        pending(0);
    });

    it("counts the photos waiting in the outbox", () => {
        pending(3);

        const { result } = renderHook(() => usePhotoOutbox());

        expect(result.current.pendingCount).toBe(3);
        expect(result.current.busy).toBe(false);
        expect(result.current.lastReport).toBeNull();
    });

    it("queues the picked photos for sending", async () => {
        jest.mocked(pickTestPhotos).mockResolvedValue(["a.jpg", "b.jpg"]);
        const { result } = renderHook(() => usePhotoOutbox());

        await act(() => result.current.addTestPhotos());

        expect(enqueuePhotos).toHaveBeenCalledWith(["a.jpg", "b.jpg"]);
        expect(result.current.lastReport).toBe("2 photo(s) ajoutée(s)");
        expect(result.current.busy).toBe(false);
    });

    it("shows the error of an action that failed", async () => {
        const { result } = renderHook(() => usePhotoOutbox());

        jest.mocked(pickTestPhotos).mockRejectedValueOnce(
            new Error("no permission"),
        );
        await act(() => result.current.addTestPhotos());
        expect(result.current.lastReport).toBe("no permission");

        jest.mocked(pickTestPhotos).mockRejectedValueOnce("boom");
        await act(() => result.current.addTestPhotos());
        expect(result.current.lastReport).toBe("Erreur");
        expect(result.current.busy).toBe(false);
    });
});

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
