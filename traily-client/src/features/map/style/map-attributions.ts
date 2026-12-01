import { MAPBOX_ATTRIBUTIONS } from "./mapbox-style";

/**
 * Data-source attributions for the credits screen. The native maps draw
 * with Mapbox, which also shows its logo and attribution on every map.
 */
export function getAllAttributions(): string[] {
    return [...MAPBOX_ATTRIBUTIONS];
}
