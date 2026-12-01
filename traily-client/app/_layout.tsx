import "@/global.css";

import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";

import { ThemeRoot } from "@/components/theme-root";
import { AUTH_REQUIRED } from "@/constants/config";
import { useHydrateSession } from "@/features/auth";
import { usePreferencesReady } from "@/lib/preferences";
import { useSessionStore } from "@/store/session";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
    const status = useSessionStore((s) => s.status);
    useHydrateSession();
    const preferencesReady = usePreferencesReady();

    // The splash screen stays up until the stored session is known, and
    // the screens wait for the stored settings (read in a few ms).
    if (status === "loading" || !preferencesReady) return null;

    const signedIn = !AUTH_REQUIRED || status === "authenticated";
    return (
        <ThemeRoot>
            <Stack screenOptions={{ headerShown: false }}>
                <Stack.Protected guard={signedIn}>
                    <Stack.Screen name="(app)" />
                    <Stack.Screen name="onboarding" />
                </Stack.Protected>
                <Stack.Protected guard={!signedIn}>
                    <Stack.Screen name="(public)" />
                </Stack.Protected>
            </Stack>
        </ThemeRoot>
    );
}
