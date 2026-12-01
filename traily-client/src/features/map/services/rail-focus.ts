type LngLat = [number, number];

/**
 * Point of the route the camera looks at while it rides the hike rail, for
 * the map to mark it; null off the rail. Set at the camera's own pace,
 * outside renders: only what subscribes redraws.
 */
export interface RailFocusStore {
    get: () => LngLat | null;
    set: (point: LngLat | null) => void;
    subscribe: (listener: () => void) => () => void;
}

export function createRailFocusStore(): RailFocusStore {
    let point: LngLat | null = null;
    const listeners = new Set<() => void>();
    return {
        get: () => point,
        set(next) {
            if (next === point) return;
            point = next;
            listeners.forEach((listener) => listener());
        },
        subscribe(listener) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
    };
}
