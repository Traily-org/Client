import * as Haptics from "expo-haptics";
import { useEffect, useRef } from "react";

import { getReminderDueAt } from "../services/off-trail-reminder";
import type { HikeTracking } from "../types";

/**
 * Vibrates when the walker leaves the planned route (a warning), now and
 * then while a detour lasts or goes far (unless `muted`), and when they
 * rejoin it (a success). `tracking` is null without a hike in progress:
 * starting or ending one doesn't vibrate.
 */
export function useOffTrailFeedback(
    tracking: HikeTracking | null,
    muted: boolean,
) {
    const offTrail = tracking ? tracking.offTrail : null;
    const previousRef = useRef(offTrail);
    // Fix time of the current detour's last reminder.
    const lastReminderRef = useRef<number | null>(null);

    useEffect(() => {
        const previous = previousRef.current;
        previousRef.current = offTrail;
        if (previous === null || offTrail === null || previous === offTrail) {
            return;
        }
        void Haptics.notificationAsync(
            offTrail
                ? Haptics.NotificationFeedbackType.Warning
                : Haptics.NotificationFeedbackType.Success,
        );
    }, [offTrail]);

    useEffect(() => {
        if (!tracking || !tracking.offTrail) {
            lastReminderRef.current = null;
            return;
        }
        if (muted) return;
        const dueAt = getReminderDueAt(tracking, lastReminderRef.current);
        if (dueAt === null) return;
        lastReminderRef.current = dueAt;
        void Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Warning,
        );
    }, [tracking, muted]);
}
