import { Stack } from "expo-router";
import { useLayoutEffect } from "react";

import { HeaderCloseButton } from "@/components/header-close-button";
import { AUTH_REQUIRED } from "@/constants/config";
import { startHikePersistence, useHikeSync } from "@/features/hike-session";
import { usePhotoSync } from "@/features/photo-outbox";
import { savedTrails, SHEET_TOP_RADIUS } from "@/features/trails";
import { useSyncTriggers } from "@/lib/sync";
import { useSessionStore } from "@/store/session";

/** Screens opened from the settings: a modal with a "Fermer" button. */
function settingsModal(title: string) {
    return {
        title,
        presentation: "modal" as const,
        headerRight: () => <HeaderCloseButton href="/settings" />,
    };
}

/** Brings back what the phone kept of the account, then keeps it up to date. */
function useOfflineData(userId: string | null) {
    // Before the screen is drawn: it must not show the last account's hike.
    useLayoutEffect(() => {
        // Signing out: these screens are about to go.
        if (userId === null && AUTH_REQUIRED) return;
        const hike = startHikePersistence(
            userId ?? "anonymous",
            savedTrails.load(),
        );
        return () => void hike.stop();
    }, [userId]);
}

// Presentation of each screen, as decided in TRA-119 / TRA-123.
export default function AppLayout() {
    const userId = useSessionStore((s) => s.user?.id ?? null);
    useOfflineData(userId);
    // Before the triggers: the queue must know how to send each action. The
    // hikes first: their photos refer to them.
    useHikeSync(userId);
    usePhotoSync(userId);
    useSyncTriggers(userId);

    return (
        <Stack screenOptions={{ headerShown: true }}>
            <Stack.Screen name="index" options={{ headerShown: false }} />
            {/* Trail sheet reached from outside the search (history, deep
                links); the search raises its own panel. Draws its own header
                (favorite, close) and grabber, as that panel: the native
                grabber doesn't show on Android. */}
            <Stack.Screen
                name="trail/[trailId]"
                options={{
                    presentation: "formSheet",
                    sheetCornerRadius: SHEET_TOP_RADIUS,
                    headerShown: false,
                }}
            />
            {/* Map of a trail's route on the whole screen, over its sheet. */}
            <Stack.Screen
                name="trail-map/[trailId]"
                options={{
                    presentation: "fullScreenModal",
                    headerShown: false,
                }}
            />
            {/* Over the trail sheet, which a pushed screen would go under. */}
            <Stack.Screen
                name="user/[userId]"
                options={{ presentation: "modal" }}
            />
            {/* Camera then identification, back to the hike when done. */}
            <Stack.Screen
                name="capture"
                options={{
                    presentation: "fullScreenModal",
                    headerShown: false,
                }}
            />
            {/* No swipe-to-dismiss: the hike is not saved yet. */}
            <Stack.Screen
                name="hike-summary"
                options={{
                    title: "Fin de rando",
                    presentation: "modal",
                    gestureEnabled: false,
                    headerBackVisible: false,
                    // The web header ignores headerBackVisible.
                    headerLeft: () => null,
                }}
            />
            <Stack.Screen
                name="settings/index"
                options={{ title: "Paramètres" }}
            />
            <Stack.Screen
                name="settings/personal-info"
                options={settingsModal("Mes informations")}
            />
            <Stack.Screen
                name="settings/credits"
                options={settingsModal("Crédits")}
            />
            {/* Full page with a back button: the onboarding is a multi-page flow. */}
            <Stack.Screen
                name="settings/onboarding"
                options={{ title: "Onboarding éthique" }}
            />
        </Stack>
    );
}
