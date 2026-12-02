import { getDatabase } from "@/lib/db";
import {
    PermanentSyncError,
    syncEngine,
    type NewSyncAction,
    type SyncHandler,
} from "@/lib/sync";

import { sendPhoto } from "./photo-api";
import { contentTypeOf } from "./photo-file";
import { listPendingPhotos } from "./photo-outbox";
import { addSentPhoto } from "./sent-photos";

/** Kind of the photos in the sync queue. */
export const PHOTO_KIND = "photo";

/** Reads a text field of a JSON object, null without one. */
function readText(value: unknown, field: string): string | null {
    if (typeof value !== "object" || value === null) return null;
    const text: unknown = (value as Record<string, unknown>)[field];
    return typeof text === "string" ? text : null;
}

function readContentType(name: string): string {
    try {
        return contentTypeOf(name);
    } catch (error) {
        throw new PermanentSyncError(String(error));
    }
}

/** Sends the photo of an action, then takes it out of the outbox. */
export const sendPhotoAction: SyncHandler = async (action, context) => {
    const name = readText(action.payload, "name");
    const photo = listPendingPhotos().find((pending) => pending.name === name);
    // Already sent: the app closed before the action was forgotten.
    if (!photo) return;

    const identification = await sendPhoto(
        readContentType(photo.name),
        photo.sizeBytes,
        (upload, control) => photo.upload(upload, control),
        {
            photoId: readText(action.progress, "photoId"),
            savePhotoId: (photoId) => context.saveProgress({ photoId }),
            checkActive: () => context.checkActive(),
        },
    );
    // A failure keeps the action, whose next attempt confirms the same photo.
    addSentPhoto({ photoUri: photo.markSent(), identification });
};

interface PhotoQueue {
    enqueue(action: NewSyncAction): Promise<boolean>;
}

/**
 * Puts photos of the outbox in the sync queue, for the signed-in user. Those
 * already in it stay as they are, whoever they belong to.
 */
export async function enqueuePhotos(
    names: string[],
    queue: PhotoQueue = syncEngine,
): Promise<void> {
    for (const name of names) {
        // Named after their id.
        const id = name.replace(/\.[^.]*$/, "");
        await queue.enqueue({ id, kind: PHOTO_KIND, payload: { name } });
    }
}

async function hasDatabase(): Promise<boolean> {
    return (await getDatabase()) !== null;
}

/**
 * Puts every photo of the outbox in the sync queue. Not without the database:
 * only it knows whose the photos of earlier launches are and how far they
 * went. They wait for a launch where it opens.
 */
export async function enqueuePendingPhotos(
    queue: PhotoQueue = syncEngine,
    canTellOwner: () => Promise<boolean> = hasDatabase,
): Promise<void> {
    if (!(await canTellOwner())) return;
    const names = listPendingPhotos().map((photo) => photo.name);
    await enqueuePhotos(names, queue);
}
