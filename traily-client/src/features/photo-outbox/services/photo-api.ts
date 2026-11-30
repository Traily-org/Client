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

interface UploadUrlDto {
    upload_url: string;
}

interface ConfirmDto {
    /** Null when the AI service is unavailable. */
    identification: Identification | null;
}

/**
 * Sends one outbox photo: asks the API for an upload URL, lets `put` send the
 * file there (native or web), then confirms it, which runs the species
 * identification. `put` returns the HTTP status of the upload.
 */
export async function sendPhoto(
    id: string,
    sizeBytes: number,
    put: (uploadUrl: string) => Promise<number>,
): Promise<Identification | null> {
    if (API_MOCK) return fakeUpload();

    const { upload_url } = await apiClient.request<UploadUrlDto>(
        "/photos/upload-url",
        { method: "POST", body: { id, size_bytes: sizeBytes } },
    );
    const status = await put(upload_url);
    if (status < 200 || status >= 300) {
        throw new Error(`storage refused the photo (${status})`);
    }
    const { identification } = await apiClient.request<ConfirmDto>(
        `/photos/${id}/confirm`,
        { method: "PATCH", timeoutMs: CONFIRM_TIMEOUT_MS },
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
