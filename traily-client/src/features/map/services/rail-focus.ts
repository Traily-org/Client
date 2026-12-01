/**
 * Where the point of the route the camera looks at shows on screen while it
 * rides the hike rail, from the camera's focus (where the walker sits on
 * screen while followed), in points: right and down. Right on the focus
 * unless the camera is drawn off the route by the magnet or still joining
 * it. Null off the rail.
 */
export interface RailFocusOffset {
    dx: number;
    dy: number;
}

/**
 * The rail camera's focus mark, set at each of its frames, outside
 * renders: only what subscribes follows it.
 */
export interface RailFocusStore {
    get: () => RailFocusOffset | null;
    set: (offset: RailFocusOffset | null) => void;
    subscribe: (listener: () => void) => () => void;
}

export function createRailFocusStore(): RailFocusStore {
    let offset: RailFocusOffset | null = null;
    const listeners = new Set<() => void>();
    return {
        get: () => offset,
        set(next) {
            if (next === null && offset === null) return;
            offset = next;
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
