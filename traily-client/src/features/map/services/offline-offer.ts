/** A trail whose map the walker may keep for offline use. */
export interface OfflineOfferTrail {
    id: string;
    name: string;
}

// The offer shown, the trails offered and those asked for during this
// session. A map once on the device is found again by its packs.
let offer: OfflineOfferTrail | null = null;
const offered = new Set<string>();
const requested = new Set<string>();
const listeners = new Set<() => void>();

function notify() {
    listeners.forEach((listener) => listener());
}

export function subscribeOfflineOffer(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

/** The offer to download a trail's map, shown over the map; null if none. */
export function getOfflineOffer(): OfflineOfferTrail | null {
    return offer;
}

/** Offers to download the map of `trail`. */
export function openOfflineOffer(trail: OfflineOfferTrail) {
    offered.add(trail.id);
    offer = trail;
    notify();
}

export function closeOfflineOffer() {
    offer = null;
    notify();
}

/** Whether the download was offered for this trail during this session. */
export function wasOfflineOffered(trailId: string): boolean {
    return offered.has(trailId);
}

/** The walker asked for the map of this trail: it downloads. */
export function requestTrailMap(trailId: string) {
    requested.add(trailId);
    notify();
}

export function isTrailMapRequested(trailId: string): boolean {
    return requested.has(trailId);
}
