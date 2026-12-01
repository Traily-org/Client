/**
 * Lowest zoom level the map can be zoomed out to. 0 = no limit (the whole
 * world, MapLibre's own default). Raise it (e.g. 12) to keep the view around
 * the area the app cares about: at a near-global view most tiles aren't
 * cached yet and stay visibly blank while they load. Zooms 0-2 all look like
 * "the whole world", so use 5+ for the limit to actually be noticeable.
 *
 * Zooming in has no client-side cap (MapLibre's default max, 22, applies).
 * Past the source data's own max zoom the deepest available tile is just
 * scaled up ("overzoom"), which is normal MapLibre behavior, not a bug.
 */
export const MAP_MIN_ZOOM = 0;

export const API_URL =
    process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:8080/api/v1";
export const API_TIMEOUT_MS = 15_000;
/** Use in-memory fakes instead of the backend (no auth endpoints yet). */
export const API_MOCK = process.env.EXPO_PUBLIC_API_MOCK === "true";
/**
 * Whether the app asks to sign in before the map. Set to false to open on
 * the map without a session (e.g. to try the map without the backend).
 */
export const AUTH_REQUIRED = true;
