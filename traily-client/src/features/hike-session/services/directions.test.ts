import { Linking, Platform } from "react-native";

import {
    getDirectionsApps,
    getDirectionsUrl,
    openDirections,
} from "./directions";

const TRAILHEAD = {
    name: "Tour du Semnoz (boucle)",
    lngLat: [6.12, 45.8] as [number, number],
};

function setPlatform(os: typeof Platform.OS, version: string | number) {
    jest.replaceProperty(Platform, "OS", os);
    jest.spyOn(Platform, "Version", "get").mockReturnValue(version as never);
}

describe("directions", () => {
    afterEach(() => jest.restoreAllMocks());

    it("offers the apps of each platform", () => {
        setPlatform("ios", "26.0");
        expect(getDirectionsApps()).toEqual([
            "apple-maps",
            "google-maps",
            "waze",
        ]);
        setPlatform("android", 36);
        expect(getDirectionsApps()).toEqual(["google-maps", "waze", "other"]);
        setPlatform("web", 0);
        expect(getDirectionsApps()).toEqual(["google-maps", "waze"]);
    });

    it("puts the latitude first, as the apps expect", () => {
        expect(getDirectionsUrl("google-maps", TRAILHEAD)).toBe(
            "https://www.google.com/maps/dir/?api=1&destination=45.800000%2C6.120000&travelmode=driving",
        );
        expect(getDirectionsUrl("waze", TRAILHEAD)).toBe(
            "https://waze.com/ul?ll=45.800000%2C6.120000&navigate=yes",
        );
    });

    it("names the trail in the geo link, without its parentheses", () => {
        expect(getDirectionsUrl("other", TRAILHEAD)).toBe(
            "geo:0,0?q=45.800000,6.120000(Tour%20du%20Semnoz%20%20boucle%20)",
        );
    });

    it.each([
        [
            "18.3.1",
            "https://maps.apple.com/?daddr=45.800000%2C6.120000&dirflg=d",
        ],
        [
            "18.4",
            "https://maps.apple.com/directions?destination=45.800000%2C6.120000&mode=driving",
        ],
        [
            "26.0",
            "https://maps.apple.com/directions?destination=45.800000%2C6.120000&mode=driving",
        ],
    ])("uses the Apple Maps link iOS %s knows", (version, url) => {
        setPlatform("ios", version);
        expect(getDirectionsUrl("apple-maps", TRAILHEAD)).toBe(url);
    });

    it("tells whether the link could be opened", async () => {
        const openURL = jest.spyOn(Linking, "openURL");
        openURL.mockResolvedValueOnce(true);
        await expect(openDirections("waze", TRAILHEAD)).resolves.toBe(true);
        openURL.mockRejectedValueOnce(new Error("no app"));
        await expect(openDirections("other", TRAILHEAD)).resolves.toBe(false);
    });
});
