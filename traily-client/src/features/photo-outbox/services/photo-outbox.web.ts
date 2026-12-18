/**
 * Web version of the outbox, for development only: expo-file-system has no
 * web implementation, so the photos wait in memory.
 * shortcut: lost on page reload, so the offline part is only testable on a phone.
 */
import { ApiError } from "@/lib/api/client";
import { PermanentSyncError } from "@/lib/sync";

import type { PhotoUpload, UploadControl } from "./photo-api";
import { createPhotoId } from "./photo-file";
import type { OutboxPhoto } from "./photo-outbox";

const outbox: OutboxPhoto[] = [];

export function listPendingPhotos(): OutboxPhoto[] {
    return [...outbox];
}

/** The browser says nothing of why a request failed: the file tells. */
async function toUploadError(file: File): Promise<Error> {
    try {
        await file.slice(0, 1).arrayBuffer();
    } catch (error) {
        return new PermanentSyncError(`can't read the photo: ${String(error)}`);
    }
    return new ApiError(0, "network_error", "the photo upload failed");
}

/** Sends a file (see `PutPhoto`). Not with fetch, which tells no progress. */
export function putFile(
    file: File,
    upload: PhotoUpload,
    { signal, onProgress }: UploadControl,
): Promise<number> {
    return new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open(upload.method, upload.url);
        for (const [name, value] of Object.entries(upload.headers)) {
            request.setRequestHeader(name, value);
        }
        request.upload.onprogress = () => onProgress();
        request.onload = () => resolve(request.status);
        request.onerror = () => void toUploadError(file).then(reject);
        request.onabort = () =>
            reject(new ApiError(0, "network_error", "upload cancelled"));
        signal.addEventListener("abort", () => request.abort());
        request.send(file);
    });
}

function addPhoto(file: File): string {
    const extension = file.name.match(/[.][^.]*$/)?.[0] ?? ".jpg";
    const photo: OutboxPhoto = {
        name: `${createPhotoId()}${extension}`,
        sizeBytes: file.size,
        upload: (request, control) => putFile(file, request, control),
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
