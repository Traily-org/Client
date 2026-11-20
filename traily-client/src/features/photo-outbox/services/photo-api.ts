import { File, UploadType } from "expo-file-system";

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

interface UploadUrlDto {
    upload_url: string;
}

interface ConfirmDto {
    /** Null when the AI service is unavailable. */
    identification: Identification | null;
}

/**
 * Sends one outbox photo: asks the API for an upload URL, PUTs the file to
 * object storage, then confirms it, which runs the species identification.
 */
export async function uploadPhoto(
    file: File,
    id: string,
): Promise<Identification | null> {
    if (API_MOCK) return fakeUpload();

    const { upload_url } = await apiClient.request<UploadUrlDto>(
        "/photos/upload-url",
        { method: "POST", body: { id, size_bytes: file.size } },
    );
    const put = await file.upload(upload_url, {
        httpMethod: "PUT",
        uploadType: UploadType.BINARY_CONTENT,
    });
    if (put.status < 200 || put.status >= 300) {
        throw new Error(`storage refused the photo (${put.status})`);
    }
    const { identification } = await apiClient.request<ConfirmDto>(
        `/photos/${id}/confirm`,
        { method: "PATCH" },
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
