import { useEffect } from "react";

import { registerHikeHandlers, watchHikeStarts } from "../services/hike-sync";

/**
 * Sends the hikes to the server. Used once, by the layout of the signed-in
 * screens.
 */
export function useHikeSync(userId: string | null) {
    useEffect(() => {
        registerHikeHandlers();
        return watchHikeStarts();
    }, [userId]);
}
