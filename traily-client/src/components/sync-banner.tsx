import { useEffect } from "react";
import {
    AccessibilityInfo,
    Platform,
    StyleSheet,
    Text,
    View,
} from "react-native";

import { MIN_TOUCH_TARGET } from "@/constants/accessibility";
import { useIsOffline } from "@/hooks/use-is-offline";
import { useThemeColors } from "@/hooks/use-theme-colors";
import { syncEngine, useSyncStatus } from "@/lib/sync";

import { GlassButton } from "./glass-button";
import { GlassSurface, useGlassColors } from "./glass-surface";
import { Icon } from "./icon";

const PILL_HEIGHT = 36;
const ICON_SIZE = 16;

/** "1 envoi en attente", "3 envois en attente". */
function countSends(count: number, state: string): string {
    return `${count} ${count > 1 ? "envois" : "envoi"} ${state}`;
}

/**
 * Tells that the app is offline and what waits to be sent, and offers to
 * send again what the server refused. Nothing while all goes well. Made to
 * lie on the map.
 */
export function SyncBanner() {
    const offline = useIsOffline();
    const { pending, failed } = useSyncStatus();
    const colors = useThemeColors();
    const { ink } = useGlassColors();

    const offlineText = offline
        ? pending > 0
            ? `Hors ligne · ${countSends(pending, "en attente")}`
            : "Hors ligne"
        : null;
    const failedText =
        failed > 0 ? `${countSends(failed, "en échec")} · Réessayer` : null;

    // iOS has no live regions: said out loud when it changes.
    useEffect(() => {
        if (Platform.OS === "ios" && offlineText) {
            AccessibilityInfo.announceForAccessibility(offlineText);
        }
    }, [offlineText]);

    if (!offlineText && !failedText) return null;

    return (
        <View style={styles.banner}>
            {offlineText && (
                <View accessibilityLiveRegion="polite" style={styles.pill}>
                    <GlassSurface
                        style={[StyleSheet.absoluteFill, styles.pillRadius]}
                    />
                    <Icon
                        ios="wifi.slash"
                        material="wifi_off"
                        size={ICON_SIZE}
                        color={colors.warning}
                    />
                    <Text style={[styles.text, { color: ink }]}>
                        {offlineText}
                    </Text>
                </View>
            )}
            {failedText && (
                <GlassButton
                    accessibilityLabel={failedText}
                    radius={MIN_TOUCH_TARGET / 2}
                    onPress={() => void syncEngine.retryNow()}
                    style={[styles.pill, styles.button]}
                >
                    <Icon
                        ios="exclamationmark.triangle.fill"
                        material="warning"
                        size={ICON_SIZE}
                        color={colors.danger}
                    />
                    <Text style={[styles.text, { color: ink }]}>
                        {failedText}
                    </Text>
                </GlassButton>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    banner: {
        alignItems: "flex-start",
        gap: 8,
        marginBottom: 8,
        pointerEvents: "box-none",
    },
    pill: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        minHeight: PILL_HEIGHT,
        paddingHorizontal: 14,
        paddingVertical: 6,
    },
    pillRadius: { borderRadius: PILL_HEIGHT / 2 },
    button: { minHeight: MIN_TOUCH_TARGET },
    text: {
        flexShrink: 1,
        fontSize: 14,
        fontWeight: "600",
    },
});
