import { Directory, File, Paths } from "expo-file-system";

import { uploadPhoto } from "./photo-api";
import { createPhotoId, type SendReport, sendPending } from "./send-pending";

/**
 * Photos waiting to be sent to the backend. Kept in the document directory so
 * the system never clears them, even across restarts.
 * TODO(TRA-130): merge into the offline sync engine when it exists.
 */
const OUTBOX = new Directory(Paths.document, "photo-outbox");

function outbox(): Directory {
    if (!OUTBOX.exists) OUTBOX.create({ intermediates: true });
    return OUTBOX;
}

export function listPendingPhotos(): File[] {
    return outbox()
        .list()
        .filter((entry): entry is File => entry instanceof File);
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

export function sendPendingPhotos(): Promise<SendReport> {
    const files = listPendingPhotos();
    return sendPending(
        files.map((file) => ({ name: file.name, remove: () => file.delete() })),
        (photo) => uploadPhoto(photo.name),
    );
}
