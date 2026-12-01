import type { ApiClient, RequestOptions } from "@/lib/api/client";

import type { Identification, PhotoUpload } from "./photo-api";
import { createPhotoApi } from "./photo-api-http";

const upload: PhotoUpload = {
    method: "PUT",
    url: "https://storage.test/photos/p-1",
    headers: { "Content-Type": "image/jpeg" },
};

const identification: Identification = {
    species: "Bellis perennis",
    common_name: "Pâquerette",
    confidence: 0.91,
    abstained: false,
    abstain_reason: null,
    alternatives: [],
};

function fakeClient(confirm: { identification: Identification | null }) {
    const request = jest.fn(async (path: string, _options?: RequestOptions) =>
        path === "/photos" ? { photo: { id: "p-1" }, upload } : confirm,
    );
    return { client: { request } as unknown as ApiClient, request };
}

describe("createPhotoApi", () => {
    it("requests an upload, puts the file, then confirms it", async () => {
        const { client, request } = fakeClient({ identification });
        const put = jest.fn(async () => 200);

        await expect(
            createPhotoApi(client).send("image/jpeg", 1234, put),
        ).resolves.toEqual(identification);

        expect(request).toHaveBeenNthCalledWith(1, "/photos", {
            method: "POST",
            body: { content_type: "image/jpeg", size_bytes: 1234 },
        });
        expect(put).toHaveBeenCalledWith(upload);
        expect(request).toHaveBeenNthCalledWith(2, "/photos/p-1/confirm", {
            method: "POST",
            timeoutMs: 45_000,
        });
    });

    it("fails when the storage refuses the file", async () => {
        const { client, request } = fakeClient({ identification });

        await expect(
            createPhotoApi(client).send("image/jpeg", 1234, async () => 403),
        ).rejects.toThrow("storage refused the photo (403)");
        expect(request).toHaveBeenCalledTimes(1);
    });

    it("returns null when the AI is unavailable", async () => {
        const { client } = fakeClient({ identification: null });

        await expect(
            createPhotoApi(client).send("image/jpeg", 1234, async () => 200),
        ).resolves.toBeNull();
    });
});
