import { ApiError, type RequestOptions } from "@/lib/api/client";

import type { Identification, PhotoUpload } from "../services/photo-api";

export const DAISY: Identification = {
    species: "Bellis perennis",
    common_name: "Pâquerette",
    confidence: 0.91,
    abstained: false,
    abstain_reason: null,
    alternatives: [],
};

export type PhotoStep = "request" | "put" | "confirm";

/**
 * Photo endpoints of the backend and its storage, in memory, with the same
 * rules: the server picks the id, a photo is confirmed once its file is there,
 * and confirming again gives no identification.
 */
export function createFakePhotoServer() {
    const photos = new Map<string, { file: boolean; confirmed: boolean }>();
    const requests: string[] = [];
    let lost: PhotoStep | null = null;
    let nextId = 1;

    /** The server did its part, but its answer never reaches the phone. */
    function answer<T>(step: PhotoStep, value: T): T {
        if (lost !== step) return value;
        lost = null;
        // The file goes out without the API client: a cut is a plain error.
        if (step === "put") throw new Error("cut");
        throw new ApiError(0, "network_error", "cut");
    }

    function confirm(id: string) {
        const photo = photos.get(id);
        if (!photo) throw new ApiError(404, "NOT_FOUND", "no such photo");
        if (!photo.file) throw new ApiError(409, "CONFLICT", "not uploaded");
        const identification = photo.confirmed ? null : DAISY;
        photo.confirmed = true;
        return answer("confirm", { identification });
    }

    return {
        /** Every request received, as "POST /photos". */
        requests,
        async request(path: string, options: RequestOptions = {}) {
            requests.push(`${options.method ?? "GET"} ${path}`);
            if (path !== "/photos") return confirm(path.split("/")[2]);
            const id = `server-${nextId++}`;
            photos.set(id, { file: false, confirmed: false });
            const upload: PhotoUpload = {
                method: "PUT",
                url: `https://storage.test/${id}`,
                headers: {},
            };
            return answer("request", { photo: { id }, upload });
        },
        async put(upload: PhotoUpload) {
            const photo = photos.get(upload.url.split("/").pop() ?? "");
            if (!photo) return 403;
            photo.file = true;
            return answer("put", 200);
        },
        loseNextAnswer(step: PhotoStep) {
            lost = step;
        },
        /** What the server does to a photo left unconfirmed for a day. */
        purge(id: string) {
            photos.delete(id);
        },
        confirmedCount: () =>
            [...photos.values()].filter((photo) => photo.confirmed).length,
    };
}
