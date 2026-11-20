import { useState } from "react";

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

    async function run(action: () => Promise<string>) {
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
        addTestPhotos: () =>
            run(async () => `${await pickTestPhotos()} photo(s) ajoutée(s)`),
        sendPhotos: () =>
            run(async () => {
                const { sent, failed } = await sendPendingPhotos();
                return `${sent} envoyée(s), ${failed} en échec`;
            }),
    };
}
