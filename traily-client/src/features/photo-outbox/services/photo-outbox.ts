import { Directory, File, Paths, UploadType } from "expo-file-system";

import type { PhotoUpload } from "./photo-api";
import { createPhotoId } from "./photo-file";

/** A photo waiting to be sent, whose file the platform knows how to handle. */
export interface OutboxPhoto {
    /** File name, `<uuid>.<ext>`. */
    name: string;
    sizeBytes: number;
    /** Sends the file straight to the storage, returns the HTTP status. */
    upload(request: PhotoUpload): Promise<number>;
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

function toOutboxPhoto(file: File): OutboxPhoto {
    return {
        name: file.name,
        sizeBytes: file.size,
        async upload(request) {
            const put = await file.upload(request.url, {
                httpMethod: request.method as "PUT",
                headers: request.headers,
                uploadType: UploadType.BINARY_CONTENT,
            });
            return put.status;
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

/** Copies a photo into the outbox under a fresh photo id. */
export function addPhoto(source: File): void {
    const extension = source.extension || ".jpg";
    source.copySync(new File(outbox(), `${createPhotoId()}${extension}`));
}

/**
 * Dev only, until the camera exists (TRA-60): pick photos on the device and
 * queue them. Returns how many were added.
 */
export async function pickTestPhotos(): Promise<number> {
    const picked = await File.pickFileAsync({
        multipleFiles: true,
        mimeTypes: ["image/*"],
    });
    if (picked.canceled) return 0;
    picked.result.forEach(addPhoto);
    return picked.result.length;
}
