import { Stack } from "expo-router";

import { HeaderCloseButton } from "@/components/header-close-button";
import { SHEET_TOP_RADIUS } from "@/features/trails";

/** Screens opened from the settings: a modal with a "Fermer" button. */
function settingsModal(title: string) {
    return {
        title,
        presentation: "modal" as const,
        headerRight: () => <HeaderCloseButton href="/settings" />,
    };
}

// Presentation of each screen, as decided in TRA-119 / TRA-123.
export default function AppLayout() {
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
                options={{ presentation: "modal", gestureEnabled: false }}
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
