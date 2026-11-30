import { API_MOCK } from "@/constants/config";
import { apiClient } from "@/lib/api";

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

/**
 * Confirm waits for the species identification, which the backend allows up
 * to 30 s: wait a bit longer than that.
 */
const CONFIRM_TIMEOUT_MS = 45_000;

/** The presigned request that sends the file straight to the storage. */
export interface PhotoUpload {
    method: string;
    url: string;
    /** Signed headers: send exactly these, the storage refuses anything else. */
    headers: Record<string, string>;
}

interface RequestUploadDto {
    photo: { id: string };
    upload: PhotoUpload;
}

interface ConfirmDto {
    /** Null when the AI service is unavailable. */
    identification: Identification | null;
}

/**
 * Sends one outbox photo: asks the API for a presigned upload, lets `put`
 * send the file with it (native or web), then confirms it, which runs the
 * species identification. `put` returns the HTTP status of the upload.
 * shortcut: the API picks the photo id, so a retry after a lost confirm answer uploads the photo again; send a client id once the API accepts one.
 */
export async function sendPhoto(
    contentType: string,
    sizeBytes: number,
    put: (upload: PhotoUpload) => Promise<number>,
): Promise<Identification | null> {
    if (API_MOCK) return fakeUpload();

    const { photo, upload } = await apiClient.request<RequestUploadDto>(
        "/photos",
        {
            method: "POST",
            body: { content_type: contentType, size_bytes: sizeBytes },
        },
    );
    const status = await put(upload);
    if (status < 200 || status >= 300) {
        throw new Error(`storage refused the photo (${status})`);
    }
    const { identification } = await apiClient.request<ConfirmDto>(
        `/photos/${photo.id}/confirm`,
        { method: "POST", timeoutMs: CONFIRM_TIMEOUT_MS },
    );
    return identification;
}

// shortcut: fake answer when EXPO_PUBLIC_API_MOCK=true, for working without the backend.
async function fakeUpload(): Promise<Identification> {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return {
        species: "Bellis perennis",
        common_name: "Pâquerette",
        confidence: 0.91,
        abstained: false,
        abstain_reason: null,
        alternatives: [],
    };
}
