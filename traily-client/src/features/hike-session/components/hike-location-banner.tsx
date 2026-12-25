import type { AndroidSymbol, SFSymbol } from "expo-symbols";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInUp, FadeOut } from "react-native-reanimated";

import { Icon } from "@/components/icon";
import { MIN_TOUCH_TARGET } from "@/constants/accessibility";
import { withAlpha } from "@/constants/theme-colors";
import { usePressed } from "@/hooks/use-pressed";
import { useThemeColors } from "@/hooks/use-theme-colors";

import {
    useHikeLocationStatus,
    useRecordsInBackground,
} from "../hooks/use-hike-location";
import {
    hikeLocation,
    type HikeLocationStatus,
} from "../services/hike-location";

const ENTER_MS = 240;
const BUTTON_HEIGHT = 28;
/** Reaches the 44 points of a touch target around the small button. */
const BUTTON_SLOP = (MIN_TOUCH_TARGET - BUTTON_HEIGHT) / 2;

interface Message {
    text: string;
    action?: { label: string; onPress: () => void };
}

const openSettings = () => void Linking.openSettings();
const retry = () => hikeLocation.retry();

const MESSAGES: Record<HikeLocationStatus, Message | null> = {
    off: null,
    starting: null,
    tracking: null,
    searching: { text: "Recherche du signal GPS…" },
    denied: {
        text: "Position non autorisée : ta trace n’est pas enregistrée.",
        action: { label: "Autoriser", onPress: retry },
    },
    blocked: {
        text: "Position non autorisée : ta trace n’est pas enregistrée.",
        action: { label: "Réglages", onPress: openSettings },
    },
    approximate: {
        text: "Active la position exacte pour enregistrer ta trace.",
        action: { label: "Réglages", onPress: openSettings },
    },
    disabled: {
        text: "La localisation du téléphone est désactivée.",
        action: { label: "Réessayer", onPress: retry },
    },
    failed: {
        text: "GPS indisponible : ta trace n’est pas enregistrée.",
        action: { label: "Réessayer", onPress: retry },
    },
};

/** Shown while recording, when the phone refuses to do it in background. */
const ON_SCREEN_ONLY: Message = {
    text: "Garde l’app ouverte : ta trace s’arrête en arrière-plan.",
};

const ICONS: Record<
    "searching" | "problem",
    { ios: SFSymbol; material: AndroidSymbol }
> = {
    searching: { ios: "location", material: "location_searching" },
    problem: { ios: "location.slash.fill", material: "location_off" },
};

/**
 * Under the hike card while the GPS doesn't record the hike, or only with the
 * app on screen: why, and the way to fix it. Nothing once all goes well.
 */
export function HikeLocationBanner() {
    const status = useHikeLocationStatus();
    const inBackground = useRecordsInBackground();
    const message =
        status === "tracking" && !inBackground
            ? ON_SCREEN_ONLY
            : MESSAGES[status];
    const { pressed, pressHandlers } = usePressed();
    const { warning, surface, "foreground-muted": muted } = useThemeColors();

    if (!message) return null;
    const { text, action } = message;
    const color = action ? warning : muted;
    const icon = action ? ICONS.problem : ICONS.searching;

    return (
        <Animated.View
            entering={FadeInUp.duration(ENTER_MS)}
            exiting={FadeOut.duration(ENTER_MS)}
            style={[
                styles.banner,
                {
                    backgroundColor: surface,
                    borderColor: withAlpha(color, 0.35),
                },
            ]}
        >
            <View
                accessible
                accessibilityRole="alert"
                accessibilityLabel={text}
                style={styles.info}
            >
                <Icon {...icon} size={14} color={color} />
                <Text style={[styles.text, { color }]}>{text}</Text>
            </View>
            {action && (
                <Pressable
                    onPress={action.onPress}
                    {...pressHandlers}
                    accessibilityRole="button"
                    hitSlop={BUTTON_SLOP}
                    style={[
                        styles.button,
                        {
                            backgroundColor: withAlpha(
                                color,
                                pressed ? 0.24 : 0.12,
                            ),
                        },
                    ]}
                >
                    <Text style={[styles.buttonLabel, { color }]}>
                        {action.label}
                    </Text>
                </Pressable>
            )}
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    banner: {
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        maxWidth: 340,
        marginTop: 8,
        paddingLeft: 12,
        paddingRight: 6,
        paddingVertical: 6,
        minHeight: 32,
        borderRadius: 14,
        borderWidth: 1,
    },
    info: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        flexShrink: 1,
        paddingRight: 6,
    },
    text: { flexShrink: 1, fontSize: 13, fontWeight: "600" },
    button: {
        height: BUTTON_HEIGHT,
        justifyContent: "center",
        paddingHorizontal: 10,
        borderRadius: 12,
    },
    buttonLabel: { fontSize: 13, fontWeight: "600" },
});
