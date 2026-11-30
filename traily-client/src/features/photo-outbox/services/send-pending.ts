/** A photo waiting in the outbox, decoupled from the file system for tests. */
export interface PendingPhoto {
    /** File name, `<uuid>.<ext>`: the uuid is the photo id sent to the API. */
    name: string;
    remove(): void;
}

export interface SendReport<R> {
    sent: number;
    failed: number;
    /** What each successful upload returned, in sending order. */
    results: R[];
}

/**
 * Uploads the pending photos one by one. A photo leaves the outbox only once
 * its upload succeeded, so a failure keeps it for the next attempt.
 */
export async function sendPending<P extends PendingPhoto, R>(
    photos: readonly P[],
    upload: (photo: P) => Promise<R>,
): Promise<SendReport<R>> {
    const report: SendReport<R> = { sent: 0, failed: 0, results: [] };
    for (const photo of photos) {
        let result: R;
        try {
            result = await upload(photo);
        } catch {
            report.failed += 1;
            continue;
        }
        try {
            photo.remove();
        } catch {
            // Already uploaded: a leftover is re-sent later.
        }
        report.sent += 1;
        report.results.push(result);
    }
    return report;
}

const CONTENT_TYPES: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    heic: "image/heic",
};

/**
 * The media type of a photo, from its file name. Throws for a type the API
 * refuses, so the photo stays in the outbox instead of being sent.
 */
export function contentTypeOf(name: string): string {
    const extension = name.match(/\.([^.]*)$/)?.[1]?.toLowerCase() ?? "";
    const type = CONTENT_TYPES[extension];
    if (!type) throw new Error(`unsupported photo type: ${name}`);
    return type;
}

/** UUID v4 naming the outbox files, so two photos never collide. */
export function createPhotoId(): string {
    // shortcut: Math.random is not a secure source; fine for a local file name, switch to expo-crypto if ids must be unguessable.
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
}
