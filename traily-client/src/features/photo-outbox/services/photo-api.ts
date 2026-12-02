import { apiClient } from "@/lib/api";
import { ApiError } from "@/lib/api/client";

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

/** An upload without any progress for this long is taken for dead. */
export const UPLOAD_STALL_MS = 60_000;
/** Longest upload: the presigned url is refused after 15 minutes. */
export const UPLOAD_MAX_MS = 14 * 60_000;

/** How an upload is followed, and cancelled when it goes nowhere. */
export interface UploadControl {
    signal: AbortSignal;
    onProgress(): void;
}

/** Sends the file with the presigned request, returns the HTTP status. */
export type PutPhoto = (
    upload: PhotoUpload,
    control: UploadControl,
) => Promise<number>;

/** What an attempt keeps for the next one, when it is cut. */
export interface PhotoResume {
    /** Id the server gave in an earlier attempt, null on the first one. */
    photoId: string | null;
    savePhotoId(photoId: string): Promise<void>;
    /** Throws once the photo's account is no longer the signed-in one. */
    checkActive(): void;
}

/** The server has no file for this photo, or dropped it (after 24 h). */
function isFileMissing(error: unknown): boolean {
    return (
        error instanceof ApiError &&
        (error.status === 404 || error.status === 409)
    );
}

async function confirmPhoto(photoId: string): Promise<Identification | null> {
    const { identification } = await apiClient.request<ConfirmDto>(
        `/photos/${photoId}/confirm`,
        { method: "POST", timeoutMs: CONFIRM_TIMEOUT_MS },
    );
    return identification;
}

/**
 * Uploads the file, however slow the network, as long as it moves on. A dead
 * upload is cancelled, not left to share the network with the next one. A
 * failure to reach the storage is reported like one of the API: the queue
 * goes on once the network is back.
 */
async function uploadFile(put: PutPhoto, upload: PhotoUpload) {
    const controller = new AbortController();
    let giveUp = (_error: ApiError) => {};
    const gaveUp = new Promise<never>((_resolve, reject) => {
        giveUp = reject;
    });
    const stop = () => {
        giveUp(new ApiError(0, "timeout", "the photo upload stalled"));
        controller.abort();
    };
    const deadline = setTimeout(stop, UPLOAD_MAX_MS);
    let stall = setTimeout(stop, UPLOAD_STALL_MS);
    const onProgress = () => {
        clearTimeout(stall);
        if (!controller.signal.aborted) {
            stall = setTimeout(stop, UPLOAD_STALL_MS);
        }
    };
    try {
        return await Promise.race([
            put(upload, { signal: controller.signal, onProgress }),
            gaveUp,
        ]);
    } catch (error) {
        if (error instanceof ApiError) throw error;
        throw new ApiError(0, "network_error", String(error));
    } finally {
        clearTimeout(deadline);
        clearTimeout(stall);
    }
}

/**
 * Sends one outbox photo: asks the API for a presigned upload, lets `put`
 * send the file with it (native or web), then confirms it, which runs the
 * species identification. `put` returns the HTTP status of the upload.
 *
 * Cut at any step, the next attempt first confirms the photo of the last
 * one: its file may have arrived. Only a photo without file starts over, and
 * the server drops the abandoned one, never confirmed. So a photo is never
 * confirmed twice. Confirming again gives no identification, though: it is
 * lost if the answer of the first confirm is.
 */
export async function sendPhoto(
    contentType: string,
    sizeBytes: number,
    put: PutPhoto,
    resume: PhotoResume,
): Promise<Identification | null> {
    if (resume.photoId !== null) {
        resume.checkActive();
        try {
            return await confirmPhoto(resume.photoId);
        } catch (error) {
            if (!isFileMissing(error)) throw error;
        }
    }

    resume.checkActive();
    const { photo, upload } = await apiClient.request<RequestUploadDto>(
        "/photos",
        {
            method: "POST",
            body: { content_type: contentType, size_bytes: sizeBytes },
        },
    );
    // Signed out while the server answered: the photo may be the next user's.
    resume.checkActive();
    await resume.savePhotoId(photo.id);
    const status = await uploadFile(put, upload);
    if (status < 200 || status >= 300) {
        throw new Error(`storage refused the photo (${status})`);
    }

    resume.checkActive();
    try {
        return await confirmPhoto(photo.id);
    } catch (error) {
        // Not a refusal of the photo: the queue tries again later.
        if (isFileMissing(error)) {
            throw new Error("the uploaded photo is not in the storage yet");
        }
        throw error;
    }
}
