import type { ApiClient } from "@/lib/api/client";

import type { Identification, PhotoApi, PhotoUpload } from "./photo-api";

/**
 * Confirm waits for the species identification, which the backend allows up
 * to 30 s: wait a bit longer than that.
 */
const CONFIRM_TIMEOUT_MS = 45_000;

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
export function createPhotoApi(client: ApiClient): PhotoApi {
    return {
        async send(contentType, sizeBytes, put) {
            const { photo, upload } = await client.request<RequestUploadDto>(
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
            const { identification } = await client.request<ConfirmDto>(
                `/photos/${photo.id}/confirm`,
                { method: "POST", timeoutMs: CONFIRM_TIMEOUT_MS },
            );
            return identification;
        },
    };
}
