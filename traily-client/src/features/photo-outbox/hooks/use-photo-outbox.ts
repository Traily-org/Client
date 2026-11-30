import { useState } from "react";

import type { SentPhoto } from "../services/photo-api";
import {
    listPendingPhotos,
    pickTestPhotos,
    sendPendingPhotos,
} from "../services/photo-outbox";

/** Pending photo count, plus the dev actions that fill and empty the outbox. */
export function usePhotoOutbox() {
    const [pendingCount, setPendingCount] = useState(
        () => listPendingPhotos().length,
    );
    const [busy, setBusy] = useState(false);
    const [lastReport, setLastReport] = useState<string | null>(null);
    const [sentPhotos, setSentPhotos] = useState<SentPhoto[]>([]);

    async function run(action: () => Promise<string | null>) {
        setBusy(true);
        try {
            setLastReport(await action());
        } catch (error) {
            setLastReport(error instanceof Error ? error.message : "Erreur");
        } finally {
            setPendingCount(listPendingPhotos().length);
            setBusy(false);
        }
    }

    return {
        pendingCount,
        busy,
        lastReport,
        sentPhotos,
        addTestPhotos: () =>
            run(async () => `${await pickTestPhotos()} photo(s) ajoutée(s)`),
        sendPhotos: () =>
            run(async () => {
                const { failed, results } = await sendPendingPhotos();
                setSentPhotos(results);
                if (failed > 0) return `${failed} en échec, gardée(s)`;
                return results.length > 0 ? null : "Rien à envoyer";
            }),
    };
}
