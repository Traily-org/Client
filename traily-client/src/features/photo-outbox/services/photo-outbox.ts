import { Directory, File, Paths, UploadType } from "expo-file-system";

import { ApiError } from "@/lib/api/client";
import { PermanentSyncError } from "@/lib/sync";

import type { PhotoUpload, UploadControl } from "./photo-api";
import { createPhotoId } from "./photo-file";

/** A photo waiting to be sent, whose file the platform knows how to handle. */
export interface OutboxPhoto {
    /** File name, `<uuid>.<ext>`. */
    name: string;
    sizeBytes: number;
    /** Sends the file straight to the storage (see `PutPhoto`). */
    upload(request: PhotoUpload, control: UploadControl): Promise<number>;
    /** Takes the sent photo out of the outbox, returns the uri to show it. */
    markSent(): string;
}

/**
 * Photos waiting to be sent to the backend. Kept in the document directory so
 * the system never clears them, even across restarts. The sync queue sends
 * them (photo-sync).
 */
const OUTBOX = new Directory(Paths.document, "photo-outbox");

function outbox(): Directory {
    if (!OUTBOX.exists) OUTBOX.create({ intermediates: true });
    return OUTBOX;
}

/**
 * Sent photos land here instead of being deleted, so the result screen can
 * still show them.
 * shortcut: kept until the system clears the cache; switch to a server read URL with the herbarium.
 */
const SENT = new Directory(Paths.cache, "photo-outbox-sent");

function sent(): Directory {
    if (!SENT.exists) SENT.create({ intermediates: true });
    return SENT;
}

function isReadable(file: File): boolean {
    try {
        const handle = file.open();
        try {
            handle.readBytes(1);
        } finally {
            handle.close();
        }
        return true;
    } catch {
        return false;
    }
}

/** Codes of the native module for a request that failed or was cancelled. */
const REQUEST_FAILED: readonly unknown[] = [
    "ERR_UNABLE_TO_UPLOAD",
    "ERR_UPLOAD_CANCELLED",
];

/**
 * What a failed upload means for the queue. The native module gives the same
 * code for a network cut and for a file it can't read: the file tells.
 */
function toUploadError(error: unknown, file: File): unknown {
    if (!isReadable(file)) {
        return new PermanentSyncError(`can't read the photo: ${String(error)}`);
    }
    const code = error instanceof Error && "code" in error ? error.code : null;
    return REQUEST_FAILED.includes(code)
        ? new ApiError(0, "network_error", String(error))
        : error;
}

function toOutboxPhoto(file: File): OutboxPhoto {
    return {
        name: file.name,
        sizeBytes: file.size,
        async upload(request, { signal, onProgress }) {
            try {
                const put = await file.upload(request.url, {
                    httpMethod: request.method as "PUT",
                    headers: request.headers,
                    uploadType: UploadType.BINARY_CONTENT,
                    signal,
                    onProgress,
                });
                return put.status;
            } catch (error) {
                throw toUploadError(error, file);
            }
        },
        markSent() {
            const target = new File(sent(), file.name);
            file.moveSync(target, { overwrite: true });
            return target.uri;
        },
    };
}

export function listPendingPhotos(): OutboxPhoto[] {
    return outbox()
        .list()
        .filter((entry): entry is File => entry instanceof File)
        .map(toOutboxPhoto);
}

/** Copies a photo into the outbox, returns its new name. */
export function addPhoto(source: File): string {
    const extension = source.extension || ".jpg";
    const name = `${createPhotoId()}${extension}`;
    source.copySync(new File(outbox(), name));
    return name;
}

/**
 * Dev only, until the camera exists (TRA-60): pick photos on the device and
 * put them in the outbox. Returns their names.
 */
export async function pickTestPhotos(): Promise<string[]> {
    const picked = await File.pickFileAsync({
        multipleFiles: true,
        mimeTypes: ["image/*"],
    });
    if (picked.canceled) return [];
    return picked.result.map(addPhoto);
}
