import type { OfflineStorage } from "../services/offline-trail-map";

/** No offline maps on the web: nothing stored. Same API as the native hook. */
export function useOfflineStorage(): {
    storage: OfflineStorage | null;
    deleteAll: () => Promise<void>;
} {
    return { storage: null, deleteAll: async () => undefined };
}
