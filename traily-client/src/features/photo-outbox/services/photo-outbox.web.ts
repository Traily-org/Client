/**
 * Web version of the outbox, for development only: expo-file-system has no
 * web implementation, so the photos wait in memory.
 * shortcut: lost on page reload, so the offline part is only testable on a phone.
 */
import { type SentPhoto, sendPhoto } from "./photo-api";
import {
    contentTypeOf,
    createPhotoId,
    type SendReport,
    sendPending,
} from "./send-pending";

interface WebPhoto {
    name: string;
    blob: Blob;
}

const outbox: WebPhoto[] = [];

export function listPendingPhotos(): readonly WebPhoto[] {
    return outbox;
}

/** Opens the browser file picker and queues the chosen images. */
export function pickTestPhotos(): Promise<number> {
    return new Promise((resolve) => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/*";
        input.multiple = true;
        input.onchange = () => {
            const files = [...(input.files ?? [])];
            for (const file of files) {
                const extension = file.name.match(/\.[^.]*$/)?.[0] ?? ".jpg";
                outbox.push({
                    name: `${createPhotoId()}${extension}`,
                    blob: file,
                });
            }
            resolve(files.length);
        };
        input.oncancel = () => resolve(0);
        input.click();
    });
}

export function sendPendingPhotos(): Promise<SendReport<SentPhoto>> {
    const photos = outbox.map((photo) => ({
        ...photo,
        remove: () => outbox.splice(outbox.indexOf(photo), 1),
    }));
    return sendPending(photos, async (photo) => {
        const identification = await sendPhoto(
            contentTypeOf(photo.name),
            photo.blob.size,
            async (upload) => {
                const response = await fetch(upload.url, {
                    method: upload.method,
                    headers: upload.headers,
                    body: photo.blob,
                });
                return response.status;
            },
        );
        // shortcut: the object URL is never revoked, a small leak that is fine for a dev tool.
        return { photoUri: URL.createObjectURL(photo.blob), identification };
    });
}
