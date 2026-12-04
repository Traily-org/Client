import { getTrailDetails } from "./trails-service";
import { pinPhoto, toPhotoPins } from "./trail-pins";

const points = getTrailDetails("semnoz")?.pointsOfInterest ?? [];

describe("trail pins", () => {
    it("pins each point of interest with its photo and title", () => {
        expect(points.length).toBeGreaterThan(0);
        expect(toPhotoPins(points)).toEqual(
            points.map((point) => ({
                id: point.id,
                lngLat: point.lngLat,
                photoUrl: point.photo.url,
                label: point.title,
            })),
        );
    });

    it("gives the photo behind a pin, nothing for an unknown pin", () => {
        const [first] = points;
        expect(pinPhoto(points, first.id)).toEqual({
            url: first.photo.url,
            caption: first.title,
            credit: first.photo.credit,
        });
        expect(pinPhoto(points, "unknown")).toBeNull();
    });
});
