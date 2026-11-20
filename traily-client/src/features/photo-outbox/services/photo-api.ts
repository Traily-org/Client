/**
 * Sends one outbox photo to the backend.
 * TODO(TRA-52): replace with the real flow from ARCHITECTURE.md §8:
 * POST upload-url → PUT to MinIO → PATCH confirm. The photo id is the file
 * name without its extension.
 */
export async function uploadPhoto(fileName: string): Promise<void> {
    // shortcut: fake API that always succeeds, until the backend photo endpoints exist.
    await new Promise((resolve) => setTimeout(resolve, 300));
    console.log(`[photo-outbox] fake upload of ${fileName}`);
}
