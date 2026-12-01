import { API_MOCK } from "@/constants/config";
import { apiClient } from "@/lib/api";

import { createPhotoApi } from "./photo-api-http";
import { createMockPhotoApi } from "./photo-api-mock";

/** Species identification returned by the API once a photo is confirmed. */
export interface Identification {
    /** Null when the AI abstains: it never guesses. */
    species: string | null;
    common_name: string | null;
    confidence: number;
    abstained: boolean;
    abstain_reason: string | null;
    /** Best proposals, the first one is shown when the AI abstains. */
    alternatives: {
        species: string;
        common_name: string | null;
        score: number;
    }[];
}

/** A sent photo, still viewable on the device, with what the AI found. */
export interface SentPhoto {
    photoUri: string;
    identification: Identification | null;
}

/** The presigned request that sends the file straight to the storage. */
export interface PhotoUpload {
    method: string;
    url: string;
    /** Signed headers: send exactly these, the storage refuses anything else. */
    headers: Record<string, string>;
}

/** Contract shared by the HTTP implementation and the mock. */
export interface PhotoApi {
    /**
     * Sends one outbox photo: asks the API for a presigned upload, lets `put`
     * send the file with it (native or web), then confirms it, which runs the
     * species identification. `put` returns the HTTP status of the upload.
     */
    send(
        contentType: string,
        sizeBytes: number,
        put: (upload: PhotoUpload) => Promise<number>,
    ): Promise<Identification | null>;
}

// shortcut: fake answer when EXPO_PUBLIC_API_MOCK=true, for working without the backend.
const photoApi: PhotoApi = API_MOCK
    ? createMockPhotoApi()
    : createPhotoApi(apiClient);

/** Sends one outbox photo through the API, or the mock (`PhotoApi.send`). */
export const sendPhoto: PhotoApi["send"] = (contentType, sizeBytes, put) =>
    photoApi.send(contentType, sizeBytes, put);
