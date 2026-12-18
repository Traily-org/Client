import { apiClient } from "@/lib/api";

import { type Identification, type PhotoUpload, sendPhoto } from "./photo-api";

jest.mock("@/lib/api", () => ({ apiClient: { request: jest.fn() } }));

const request = apiClient.request as jest.Mock;

const UPLOAD: PhotoUpload = {
    method: "PUT",
    url: "https://storage.example.com/p1?signature=abc",
    headers: { "Content-Type": "image/jpeg" },
};
const IDENTIFICATION: Identification = {
    species: "Gentiana lutea",
    common_name: "Grande gentiane",
    confidence: 0.92,
    abstained: false,
    abstain_reason: null,
    alternatives: [],
};

describe("sendPhoto", () => {
    beforeEach(() => {
        request.mockReset();
    });

    it("uploads the photo where the API says, then confirms it", async () => {
        request
            .mockResolvedValueOnce({ photo: { id: "p1" }, upload: UPLOAD })
            .mockResolvedValueOnce({ identification: IDENTIFICATION });
        const put = jest.fn(async () => 200);

        const identification = await sendPhoto("image/jpeg", 1234, put);

        expect(request).toHaveBeenNthCalledWith(1, "/photos", {
            method: "POST",
            body: { content_type: "image/jpeg", size_bytes: 1234 },
        });
        expect(put).toHaveBeenCalledWith(UPLOAD);
        expect(request).toHaveBeenNthCalledWith(2, "/photos/p1/confirm", {
            method: "POST",
            timeoutMs: 45_000,
        });
        expect(identification).toEqual(IDENTIFICATION);
    });

    it("gives no identification when the AI is unavailable", async () => {
        request
            .mockResolvedValueOnce({ photo: { id: "p1" }, upload: UPLOAD })
            .mockResolvedValueOnce({ identification: null });

        await expect(sendPhoto("image/png", 10, async () => 204)).resolves.toBe(
            null,
        );
    });

    it.each([403, 500, 199])(
        "fails without confirming when the storage answers %i",
        async (status) => {
            request.mockResolvedValueOnce({
                photo: { id: "p1" },
                upload: UPLOAD,
            });

            await expect(
                sendPhoto("image/jpeg", 10, async () => status),
            ).rejects.toThrow(`storage refused the photo (${status})`);
            expect(request).toHaveBeenCalledTimes(1);
        },
    );
});
