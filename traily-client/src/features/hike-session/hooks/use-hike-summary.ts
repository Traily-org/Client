import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { BackHandler } from "react-native";

import { discardHike } from "../services/hike-session";
import {
    type HikeReview,
    type HikeSummary,
    summarizeHike,
} from "../services/hike-summary";
import { queueFinishedHike, queueHikeDeletion } from "../services/hike-sync";
import { useHikeSession } from "./use-hike-session";

/**
 * Opens the summary over the map once the hike ends, and again at launch if
 * the app closed before the walker saved it. Used by the map screen.
 */
export function useOpenHikeSummary() {
    const router = useRouter();
    const ended = useHikeSession().status === "ended";
    useFocusEffect(
        useCallback(() => {
            if (ended) router.push("/hike-summary");
        }, [ended, router]),
    );
}

/**
 * The hike that just ended, and what the walker does with it. The hike stays
 * on the phone until the sync queue has it. Without an ended hike, goes back
 * to the map: that is also how the screen closes once done. Until then, the
 * Android back button does nothing.
 */
export function useHikeSummary() {
    const router = useRouter();
    const session = useHikeSession();
    const hike = summarizeHike(session);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const done = hike === null;

    useEffect(() => {
        if (done) router.dismissTo("/");
    }, [done, router]);

    useEffect(() => {
        const back = BackHandler.addEventListener(
            "hardwareBackPress",
            () => true,
        );
        return () => back.remove();
    }, []);

    async function leave(queue: (hike: HikeSummary) => Promise<boolean>) {
        if (!hike || pending) return;
        setPending(true);
        setError(null);
        try {
            if (await queue(hike)) discardHike();
            else setError("Connecte-toi pour garder cette randonnée.");
        } catch {
            setError("Ça n’a pas marché. Réessaie.");
        }
        setPending(false);
    }

    return {
        hike,
        pending,
        error,
        save: (review: HikeReview) =>
            leave((ended) => queueFinishedHike(ended, review)),
        remove: () =>
            leave(async (ended) => {
                // Signed out, nothing was sent: there is nothing to delete.
                await queueHikeDeletion(ended.id);
                return true;
            }),
    };
}
