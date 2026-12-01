import { NetworkStateType, useNetworkState } from "expo-network";
import { useEffect, useEffectEvent, useSyncExternalStore } from "react";

import { useMapThreeD } from "./use-map-three-d";
import { useOfflineMapState } from "./use-offline-map-state";
import { useOfflineMapType } from "./use-offline-map-type";
import { useOfflineNetwork } from "./use-offline-network";
import {
    getOfflineMapsVersion,
    isTrailMapRequested,
    openOfflineOffer,
    subscribeOfflineOffer,
    wasOfflineOffered,
} from "../services/offline-offer";
import {
    cleanUpOfflineMaps,
    downloadTrailMap,
    stopTrailMapDownload,
} from "../services/offline-trail-map";

/** A trail whose map may be kept for offline use. */
export interface OfflineTrail {
    id: string;
    name: string;
    /** `[longitude, latitude]`, start first. */
    route: [number, number][];
}

/**
 * Offline map of the picked trail: found on the device, or offered once
 * (`OfflineMapOffer`), then downloaded if asked, in the base map chosen
 * for offline use, with the 3D relief if the 3D switch is on, over Wi-Fi
 * only unless the settings allow mobile data. Stopped once the trail is
 * let go or the network changes. Read the progress with
 * `useOfflineMapState`.
 */
export function useOfflineTrailMap(trail: OfflineTrail | null) {
    const type = useOfflineMapType();
    const terrain = useMapThreeD();
    const trailId = trail ? trail.id : null;
    const requested = useSyncExternalStore(
        subscribeOfflineOffer,
        () => trailId !== null && isTrailMapRequested(trailId),
    );
    // Deleted from the settings: looked for again.
    const mapsVersion = useSyncExternalStore(
        subscribeOfflineOffer,
        getOfflineMapsVersion,
    );

    // Maps unused for a month go, once per launch.
    useEffect(() => cleanUpOfflineMaps(), []);

    const allowed = useOfflineNetwork();
    const network = useNetworkState();
    const connected =
        network.isConnected === true && network.type !== NetworkStateType.NONE;
    const canDownload =
        connected &&
        (allowed === "any" || network.type === NetworkStateType.WIFI);

    // Before the first choice, only a request (which makes it) downloads.
    const mode = type ?? "topo";
    const asked = requested && type !== null;

    // The route of the same trail may be a new array on each render.
    const start = useEffectEvent((id: string) => {
        if (!trail) return;
        downloadTrailMap(
            { trailId: id, mode, terrain },
            trail.route,
            { canDownload, waitingFor: connected ? allowed : "any" },
            asked,
        );
    });
    useEffect(() => {
        if (!trailId) return;
        start(trailId);
        return () => stopTrailMapDownload();
    }, [
        trailId,
        mode,
        terrain,
        canDownload,
        connected,
        allowed,
        asked,
        mapsVersion,
    ]);

    // Not on the device: offered once per trail and session.
    const status = useOfflineMapState().status;
    const offer = useEffectEvent((id: string) => {
        if (trail && !wasOfflineOffered(id)) {
            openOfflineOffer({ id, name: trail.name });
        }
    });
    useEffect(() => {
        if (trailId && status === "absent") offer(trailId);
    }, [trailId, status]);
}
