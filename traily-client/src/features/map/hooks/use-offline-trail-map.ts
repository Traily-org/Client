import { NetworkStateType, useNetworkState } from "expo-network";
import { useEffect, useEffectEvent } from "react";

import { useBatterySaver } from "@/hooks/use-battery-saver";

import { useMapMode } from "./use-map-mode";
import { useMapThreeD } from "./use-map-three-d";
import { useOfflineNetwork } from "./use-offline-network";
import {
    downloadTrailMap,
    stopTrailMapDownload,
} from "../services/offline-trail-map";
import { getMapboxProfile, hasTerrain } from "../style/mapbox-style";

/** A trail whose map to keep for offline use. */
export interface OfflineTrail {
    id: string;
    /** `[longitude, latitude]`, start first. */
    route: [number, number][];
}

/**
 * Downloads the map along the picked trail, as the home map shows it (base
 * map, 3D relief), so the hike goes on without network: from the moment
 * it's picked, over Wi-Fi only unless the settings allow mobile data, again
 * for another base map, stopped once it's let go or the network changes.
 * Read the progress with `useOfflineMapState`.
 */
export function useOfflineTrailMap(trail: OfflineTrail | null) {
    const profile = getMapboxProfile(useBatterySaver());
    const chosenMode = useMapMode();
    const mode = profile.baseMap ?? chosenMode;
    const terrain = hasTerrain(useMapThreeD(), profile);
    const trailId = trail ? trail.id : null;

    const allowed = useOfflineNetwork();
    const network = useNetworkState();
    const connected =
        network.isConnected === true && network.type !== NetworkStateType.NONE;
    const canDownload =
        connected &&
        (allowed === "any" || network.type === NetworkStateType.WIFI);

    // The route of the same trail may be a new array on each render.
    const start = useEffectEvent((id: string) => {
        if (!trail) return;
        downloadTrailMap({ trailId: id, mode, terrain }, trail.route, {
            canDownload,
            waitingFor: connected ? allowed : "any",
        });
    });
    useEffect(() => {
        if (!trailId) return;
        start(trailId);
        return () => stopTrailMapDownload();
    }, [trailId, mode, terrain, canDownload, connected, allowed]);
}
