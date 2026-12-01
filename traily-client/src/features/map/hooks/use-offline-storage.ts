import { useEffect, useState, useSyncExternalStore } from "react";

import { useOfflineMapState } from "./use-offline-map-state";
import {
    getOfflineMapsVersion,
    subscribeOfflineOffer,
} from "../services/offline-offer";
import {
    deleteAllTrailMaps,
    getOfflineStorage,
    type OfflineStorage,
} from "../services/offline-trail-map";

/**
 * Room the trail maps take on the device, measured again once a download
 * ends or the maps are deleted; null while measuring. `deleteAll` deletes
 * them all.
 */
export function useOfflineStorage() {
    const mapsVersion = useSyncExternalStore(
        subscribeOfflineOffer,
        getOfflineMapsVersion,
    );
    const status = useOfflineMapState().status;
    const [storage, setStorage] = useState<OfflineStorage | null>(null);

    useEffect(() => {
        let current = true;
        getOfflineStorage()
            .then((measured) => {
                if (current) setStorage(measured);
            })
            .catch(() => {
                if (current) setStorage({ bytes: null, trails: 0 });
            });
        return () => {
            current = false;
        };
    }, [mapsVersion, status]);

    return { storage, deleteAll: deleteAllTrailMaps };
}
