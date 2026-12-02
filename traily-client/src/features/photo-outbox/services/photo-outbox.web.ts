/**
 * Web version of the outbox, for development only: expo-file-system has no
 * web implementation, so the photos wait in memory.
 * shortcut: lost on page reload, so the offline part is only testable on a phone.
 */
import { createPhotoId } from "./photo-file";
import type { OutboxPhoto } from "./photo-outbox";

const outbox: OutboxPhoto[] = [];

export function listPendingPhotos(): OutboxPhoto[] {
    return [...outbox];
}

function addPhoto(file: File) {
    const extension = file.name.match(/[.][^.]*$/)?.[0] ?? ".jpg";
    const photo: OutboxPhoto = {
        name: `${createPhotoId()}${extension}`,
        sizeBytes: file.size,
        async upload(request) {
            const response = await fetch(request.url, {
                method: request.method,
                headers: request.headers,
                body: file,
            });
            return response.status;
        },
        markSent() {
            outbox.splice(outbox.indexOf(photo), 1);
            // shortcut: the object URL is never revoked, a small leak that is fine for a dev tool.
            return URL.createObjectURL(file);
        },
    };
    outbox.push(photo);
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
            files.forEach(addPhoto);
            resolve(files.length);
        };
        input.oncancel = () => resolve(0);
        input.click();
    });
}
