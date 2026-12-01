import { MAP_ATTRIBUTIONS } from "./map-styles";

/**
 * Data-source attributions for the credits screen. The web map draws
 * MapTiler's styles, and shows them on-screen too (see MapLegalNotices), as
 * MapTiler's terms require.
 */
export function getAllAttributions(): string[] {
    return MAP_ATTRIBUTIONS.map((attribution) => attribution.label);
}
