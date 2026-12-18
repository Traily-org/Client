import { act, renderHook } from "@testing-library/react-native";

import {
    listPendingPhotos,
    pickTestPhotos,
    sendPendingPhotos,
} from "../services/photo-outbox";
import { usePhotoOutbox } from "./use-photo-outbox";

jest.mock("../services/photo-outbox", () => ({
    listPendingPhotos: jest.fn(),
    pickTestPhotos: jest.fn(),
    sendPendingPhotos: jest.fn(),
}));

const list = listPendingPhotos as jest.Mock;
const pick = pickTestPhotos as jest.Mock;
const send = sendPendingPhotos as jest.Mock;

function pending(count: number) {
    list.mockReturnValue(Array.from({ length: count }, (_, i) => `${i}.jpg`));
}

describe("usePhotoOutbox", () => {
    beforeEach(() => {
        jest.resetAllMocks();
        pending(0);
    });

    it("counts the photos waiting in the outbox", () => {
        pending(3);

        const { result } = renderHook(() => usePhotoOutbox());

        expect(result.current.pendingCount).toBe(3);
        expect(result.current.busy).toBe(false);
        expect(result.current.lastReport).toBeNull();
    });

    it("adds picked photos and counts them again", async () => {
        const { result } = renderHook(() => usePhotoOutbox());
        pick.mockImplementation(async () => {
            pending(2);
            return 2;
        });

        await act(() => result.current.addTestPhotos());

        expect(result.current.lastReport).toBe("2 photo(s) ajoutée(s)");
        expect(result.current.pendingCount).toBe(2);
        expect(result.current.busy).toBe(false);
    });

    it("shows the sent photos, with nothing to report when all went", async () => {
        pending(1);
        const sent = { photoUri: "file:///a.jpg", identification: null };
        send.mockImplementation(async () => {
            pending(0);
            return { sent: 1, failed: 0, results: [sent] };
        });
        const { result } = renderHook(() => usePhotoOutbox());

        await act(() => result.current.sendPhotos());

        expect(result.current.sentPhotos).toEqual([sent]);
        expect(result.current.lastReport).toBeNull();
        expect(result.current.pendingCount).toBe(0);
    });

    it("reports the photos kept after a failure", async () => {
        pending(2);
        send.mockResolvedValue({ sent: 0, failed: 2, results: [] });
        const { result } = renderHook(() => usePhotoOutbox());

        await act(() => result.current.sendPhotos());

        expect(result.current.lastReport).toBe("2 en échec, gardée(s)");
        expect(result.current.pendingCount).toBe(2);
    });

    it("says when there is nothing to send", async () => {
        send.mockResolvedValue({ sent: 0, failed: 0, results: [] });
        const { result } = renderHook(() => usePhotoOutbox());

        await act(() => result.current.sendPhotos());

        expect(result.current.lastReport).toBe("Rien à envoyer");
    });

    it("shows the error of an action that failed", async () => {
        const { result } = renderHook(() => usePhotoOutbox());

        pick.mockRejectedValueOnce(new Error("no permission"));
        await act(() => result.current.addTestPhotos());
        expect(result.current.lastReport).toBe("no permission");

        pick.mockRejectedValueOnce("boom");
        await act(() => result.current.addTestPhotos());
        expect(result.current.lastReport).toBe("Erreur");
        expect(result.current.busy).toBe(false);
    });
});
