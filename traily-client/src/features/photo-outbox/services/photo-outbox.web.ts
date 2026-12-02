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

function addPhoto(file: File): string {
    const extension = file.name.match(/[.][^.]*$/)?.[0] ?? ".jpg";
    const photo: OutboxPhoto = {
        name: `${createPhotoId()}${extension}`,
        sizeBytes: file.size,
        async upload(request, { signal }) {
            const response = await fetch(request.url, {
                method: request.method,
                headers: request.headers,
                body: file,
                signal,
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
    return photo.name;
}

/** Opens the browser file picker and puts the chosen images in the outbox. */
export function pickTestPhotos(): Promise<string[]> {
    return new Promise((resolve) => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/*";
        input.multiple = true;
        input.onchange = () => resolve([...(input.files ?? [])].map(addPhoto));
        input.oncancel = () => resolve([]);
        input.click();
    });
}
