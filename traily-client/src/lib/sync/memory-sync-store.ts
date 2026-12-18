import type { SyncAction, SyncStore } from "./types";

/** Actions lost when the app closes: web, or a phone without database. */
export function createMemorySyncStore(): SyncStore {
    // A Map keeps the order the actions were added in.
    const actions = new Map<string, SyncAction>();
    return {
        async add(action) {
            if (!actions.has(action.id)) actions.set(action.id, { ...action });
        },
        async list(userId) {
            return [...actions.values()]
                .filter((action) => action.userId === userId)
                .map((action) => ({ ...action }));
        },
        async update(id, patch) {
            const action = actions.get(id);
            if (action) actions.set(id, { ...action, ...patch });
        },
        async remove(id) {
            actions.delete(id);
        },
    };
}
