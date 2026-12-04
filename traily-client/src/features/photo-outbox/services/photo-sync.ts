import { getDatabase } from "@/lib/db";
import {
    PermanentSyncError,
    syncEngine,
    type NewSyncAction,
    type SyncContext,
    type SyncHandler,
} from "@/lib/sync";

import { type Identification, sendPhoto } from "./photo-api";
import { contentTypeOf } from "./photo-file";
import { listPendingPhotos, type OutboxPhoto } from "./photo-outbox";
import { addSentPhoto } from "./sent-photos";

/** Kind of the photos in the sync queue. */
export const PHOTO_KIND = "photo";

/**
 * What the queue keeps of a photo: the id the server gave, then what the AI
 * found, which the server only tells once.
 */
type PhotoProgress =
    | { photoId: string }
    | { confirmed: true; identification: Identification | null };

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

/** Sends a photo, unless an earlier attempt did, and returns what the AI found. */
async function identifyPhoto(
    photo: OutboxPhoto,
    progress: PhotoProgress | null,
    context: SyncContext,
): Promise<Identification | null> {
    if (progress && "confirmed" in progress) return progress.identification;
    const save = (next: PhotoProgress) => context.saveProgress(next);
    const identification = await sendPhoto(
        readContentType(photo.name),
        photo.sizeBytes,
        (upload, control) => photo.upload(upload, control),
        {
            photoId: readText(progress, "photoId"),
            savePhotoId: (photoId) => save({ photoId }),
            checkActive: () => context.checkActive(),
        },
    );
    try {
        await save({ confirmed: true, identification });
    } catch {
        // Only needed if the photo can't leave the outbox.
    }
    return identification;
}

/** Sends the photo of an action, then takes it out of the outbox. */
export const sendPhotoAction: SyncHandler = async (action, context) => {
    const name = readText(action.payload, "name");
    const photo = listPendingPhotos().find((pending) => pending.name === name);
    // Already sent: the app closed before the action was forgotten.
    if (!photo) return;

    const identification = await identifyPhoto(
        photo,
        action.progress as PhotoProgress | null,
        context,
    );
    // A failure keeps the action, whose next attempt only does this again.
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
