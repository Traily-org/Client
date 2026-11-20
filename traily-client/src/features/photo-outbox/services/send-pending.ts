/** A photo waiting in the outbox, decoupled from the file system for tests. */
export interface PendingPhoto {
    /** File name, `<uuid>.<ext>`: the uuid is the photo id sent to the API. */
    name: string;
    remove(): void;
}

export interface SendReport {
    sent: number;
    failed: number;
}

/**
 * Uploads the pending photos one by one. A photo leaves the outbox only once
 * its upload succeeded, so a failure keeps it for the next attempt.
 */
export async function sendPending(
    photos: readonly PendingPhoto[],
    upload: (photo: PendingPhoto) => Promise<void>,
): Promise<SendReport> {
    const report: SendReport = { sent: 0, failed: 0 };
    for (const photo of photos) {
        try {
            await upload(photo);
        } catch {
            report.failed += 1;
            continue;
        }
        photo.remove();
        report.sent += 1;
    }
    return report;
}

/** UUID v4 used as the photo id, so a replayed upload is not duplicated. */
export function createPhotoId(): string {
    // shortcut: Math.random is not a secure source; fine for an idempotency key, switch to expo-crypto if ids must be unguessable.
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
}
