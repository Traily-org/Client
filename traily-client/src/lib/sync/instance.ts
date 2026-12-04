import { getDatabase } from "@/lib/db";
import { useSessionStore } from "@/store/session";

import { createMemorySyncStore } from "./memory-sync-store";
import { createSqlSyncStore } from "./sql-sync-store";
import { createSyncEngine } from "./sync-engine";
import type { SyncStore } from "./types";

let opened: Promise<SyncStore> | null = null;

/** The phone's database, or memory without one, chosen on first use. */
function getStore(): Promise<SyncStore> {
    opened ??= getDatabase().then((db) =>
        db ? createSqlSyncStore(db) : createMemorySyncStore(),
    );
    return opened;
}

const store: SyncStore = {
    add: async (action) => (await getStore()).add(action),
    list: async (userId) => (await getStore()).list(userId),
    update: async (id, patch) => (await getStore()).update(id, patch),
    remove: async (id) => (await getStore()).remove(id),
};

/** The app's queue: every feature sends its offline actions through it. */
export const syncEngine = createSyncEngine({
    store,
    getUserId: () => useSessionStore.getState().user?.id ?? null,
});
