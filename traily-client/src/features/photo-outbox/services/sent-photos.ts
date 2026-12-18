import type { SentPhoto } from "./photo-api";

const MAX_SENT_PHOTOS = 20;

/** Photos sent since the app opened, latest first, to show their result. */
let sentPhotos: readonly SentPhoto[] = [];
const listeners = new Set<() => void>();

export function addSentPhoto(photo: SentPhoto) {
    sentPhotos = [photo, ...sentPhotos].slice(0, MAX_SENT_PHOTOS);
    listeners.forEach((listener) => listener());
}

export function getSentPhotos(): readonly SentPhoto[] {
    return sentPhotos;
}

export function subscribeSentPhotos(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}
