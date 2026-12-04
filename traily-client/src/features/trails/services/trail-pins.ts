import type { ViewedPhoto } from "@/components/photo-viewer";
import type { PhotoPin } from "@/features/map";

import type { PointOfInterest } from "../types";

/** Points of interest as photo pins on a map. */
export function toPhotoPins(points: PointOfInterest[]): PhotoPin[] {
    return points.map((point) => ({
        id: point.id,
        lngLat: point.lngLat,
        photoUrl: point.photo.url,
        label: point.title,
    }));
}

/** Photo of the point behind a pin, as the photo viewer shows it. */
export function pinPhoto(
    points: PointOfInterest[],
    pinId: string,
): ViewedPhoto | null {
    const point = points.find((candidate) => candidate.id === pinId);
    if (!point) return null;
    return {
        url: point.photo.url,
        caption: point.title,
        credit: point.photo.credit,
    };
}
