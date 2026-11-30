import { ListRow } from "@/components/list-row";
import { ListSection } from "@/components/list-section";

import { usePhotoOutbox } from "../hooks/use-photo-outbox";
import { IdentificationCard } from "./identification-card";

/** Dev tools to test the photo path without the camera (TRA-139). */
export function PhotoOutboxDevSection() {
    const {
        pendingCount,
        busy,
        lastReport,
        sentPhotos,
        addTestPhotos,
        sendPhotos,
    } = usePhotoOutbox();

    return (
        <ListSection title="Développement">
            <ListRow
                label="Ajouter des photos de test"
                description={lastReport ?? undefined}
                icon={{
                    ios: "photo.on.rectangle",
                    material: "add_photo_alternate",
                }}
                value={`${pendingCount} en attente`}
                disabled={busy}
                onPress={addTestPhotos}
            />
            <ListRow
                label="Envoyer les photos en attente"
                icon={{ ios: "arrow.up.circle.fill", material: "upload" }}
                disabled={busy || pendingCount === 0}
                onPress={sendPhotos}
            />
            {sentPhotos.map((sent) => (
                <IdentificationCard key={sent.photoUri} sent={sent} />
            ))}
        </ListSection>
    );
}
