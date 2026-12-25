import { Linking, Platform } from "react-native";

import type { LngLat } from "../types";

/** Navigation app, or `other` for the phone's own choice of apps. */
export type DirectionsApp = "apple-maps" | "google-maps" | "waze" | "other";

/** Trailhead to drive to. */
export interface Trailhead {
    /** Trail it starts, shown by the apps that take a label. */
    name: string;
    lngLat: LngLat;
}

/** First iOS version with the `/directions` links of Apple Maps. */
const UNIFIED_MAPS_IOS = { major: 18, minor: 4 };

/**
 * Apps offered on this platform. Not only the installed ones: telling them
 * apart needs a native change (`LSApplicationQueriesSchemes`), and the links
 * of Google Maps and Waze open their website when the app is missing.
 */
export function getDirectionsApps(): DirectionsApp[] {
    if (Platform.OS === "ios") return ["apple-maps", "google-maps", "waze"];
    if (Platform.OS === "android") return ["google-maps", "waze", "other"];
    return ["google-maps", "waze"];
}

/** Link that opens driving directions to the trailhead in the app. */
export function getDirectionsUrl(
    app: DirectionsApp,
    { name, lngLat }: Trailhead,
): string {
    const [lng, lat] = lngLat;
    // 6 decimals: about 10 cm, and never the 1e-7 form.
    const point = `${lat.toFixed(6)},${lng.toFixed(6)}`;
    const query = encodeURIComponent(point);
    switch (app) {
        case "apple-maps":
            return hasUnifiedMapsLinks()
                ? `https://maps.apple.com/directions?destination=${query}&mode=driving`
                : `https://maps.apple.com/?daddr=${query}&dirflg=d`;
        case "google-maps":
            return `https://www.google.com/maps/dir/?api=1&destination=${query}&travelmode=driving`;
        case "waze":
            return `https://waze.com/ul?ll=${query}&navigate=yes`;
        case "other": {
            // The label sits between parentheses: none inside it.
            const label = encodeURIComponent(name.replace(/[()]/g, " "));
            return `geo:0,0?q=${point}(${label})`;
        }
    }
}

/** Opens the app; false when nothing on the phone could open the link. */
export async function openDirections(
    app: DirectionsApp,
    trailhead: Trailhead,
): Promise<boolean> {
    try {
        await Linking.openURL(getDirectionsUrl(app, trailhead));
        return true;
    } catch {
        return false;
    }
}

function hasUnifiedMapsLinks(): boolean {
    const [major, minor = 0] = String(Platform.Version).split(".").map(Number);
    return (
        major > UNIFIED_MAPS_IOS.major ||
        (major === UNIFIED_MAPS_IOS.major && minor >= UNIFIED_MAPS_IOS.minor)
    );
}
