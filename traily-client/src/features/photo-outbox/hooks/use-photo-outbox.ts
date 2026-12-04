import { useState, useSyncExternalStore } from "react";

import { syncEngine } from "@/lib/sync";

import { listPendingPhotos, pickTestPhotos } from "../services/photo-outbox";
import { enqueuePendingPhotos, enqueuePhotos } from "../services/photo-sync";
import { getSentPhotos, subscribeSentPhotos } from "../services/sent-photos";

function countPendingPhotos() {
    return listPendingPhotos().length;
}

/** Pending photo count, plus the dev actions that fill and empty the outbox. */
export function usePhotoOutbox() {
    // Changes when a photo is sent, or after one of the actions below, which
    // redraw the component.
    const pendingCount = useSyncExternalStore(
        subscribeSentPhotos,
        countPendingPhotos,
        countPendingPhotos,
    );
    const sentPhotos = useSyncExternalStore(
        subscribeSentPhotos,
        getSentPhotos,
        getSentPhotos,
    );
    const [busy, setBusy] = useState(false);
    const [lastReport, setLastReport] = useState<string | null>(null);

    async function run(action: () => Promise<string | null>) {
        setBusy(true);
        try {
            setLastReport(await action());
        } catch (error) {
            setLastReport(error instanceof Error ? error.message : "Erreur");
        } finally {
            setBusy(false);
        }
    }

    return {
        pendingCount,
        busy,
        lastReport,
        sentPhotos,
        addTestPhotos: () =>
            run(async () => {
                const added = await pickTestPhotos();
                await enqueuePhotos(added);
                return `${added.length} photo(s) ajoutée(s)`;
            }),
        sendPhotos: () =>
            run(async () => {
                const sentBefore = getSentPhotos();
                await enqueuePendingPhotos();
                await syncEngine.retryNow();
                // Not the outbox: it also holds the other accounts' photos.
                const { pending, failed } = syncEngine.getStatus();
                const left = pending + failed;
                if (left > 0) return `${left} en échec, gardée(s)`;
                return getSentPhotos() === sentBefore ? "Rien à envoyer" : null;
            }),
    };
}
