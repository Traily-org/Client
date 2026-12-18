import { useEffect } from "react";

import { syncEngine } from "@/lib/sync";

import {
    enqueuePendingPhotos,
    PHOTO_KIND,
    sendPhotoAction,
} from "../services/photo-sync";

/**
 * Sends the photos of the outbox as soon as there is network. Used once, by
 * the layout of the signed-in screens.
 */
export function usePhotoSync(userId: string | null) {
    useEffect(() => {
        syncEngine.registerHandler(PHOTO_KIND, sendPhotoAction);
        enqueuePendingPhotos().catch((error: unknown) => {
            // Still in the outbox: queued at the next launch.
            if (__DEV__) console.log(`[photos] not queued: ${String(error)}`);
        });
    }, [userId]);
}
