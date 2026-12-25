import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/bottom-sheet";
import { Icon } from "@/components/icon";
import { MIN_TOUCH_TARGET } from "@/constants/accessibility";
import { usePressed } from "@/hooks/use-pressed";
import { useThemeColors } from "@/hooks/use-theme-colors";

import {
    type DirectionsApp,
    getDirectionsApps,
    openDirections,
    type Trailhead,
} from "../services/directions";

const APP_LABELS: Record<DirectionsApp, string> = {
    "apple-maps": "Plans",
    "google-maps": "Google Maps",
    waze: "Waze",
    other: "Autre application",
};

interface TrailheadDirectionsSheetProps {
    visible: boolean;
    trailhead: Trailhead;
    onClose: () => void;
}

/**
 * Choice of the navigation app that drives to the start of the picked
 * trail. Closes once the app opens; says so when it can't.
 */
export function TrailheadDirectionsSheet({
    visible,
    trailhead,
    onClose,
}: TrailheadDirectionsSheetProps) {
    const colors = useThemeColors();
    const [failed, setFailed] = useState(false);

    function close() {
        setFailed(false);
        onClose();
    }

    async function open(app: DirectionsApp) {
        setFailed(false);
        if (await openDirections(app, trailhead)) close();
        else setFailed(true);
    }

    return (
        <BottomSheet
            visible={visible}
            title="Aller au départ"
            subtitle={trailhead.name}
            ios="car.fill"
            material="directions_car"
            onClose={close}
        >
            <Text style={[styles.body, { color: colors.foreground }]}>
                Choisis l’app qui te guidera en voiture jusqu’au départ du
                sentier.
            </Text>
            <View style={styles.apps}>
                {getDirectionsApps().map((app) => (
                    <AppButton
                        key={app}
                        label={APP_LABELS[app]}
                        onPress={() => void open(app)}
                    />
                ))}
            </View>
            {failed && (
                <Text
                    accessibilityRole="alert"
                    style={[styles.error, { color: colors.danger }]}
                >
                    Impossible d’ouvrir cette app. Essaies-en une autre.
                </Text>
            )}
        </BottomSheet>
    );
}

function AppButton({ label, onPress }: { label: string; onPress: () => void }) {
    const { pressed, pressHandlers } = usePressed();
    const colors = useThemeColors();
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            {...pressHandlers}
            style={[
                styles.app,
                {
                    backgroundColor: pressed
                        ? colors["surface-pressed"]
                        : colors.chip,
                },
            ]}
        >
            <Text style={[styles.appLabel, { color: colors.foreground }]}>
                {label}
            </Text>
            <Icon
                ios="chevron.right"
                material="chevron_right"
                size={18}
                color={colors["foreground-muted"]}
            />
        </Pressable>
    );
}

const styles = StyleSheet.create({
    body: { fontSize: 15, lineHeight: 21 },
    apps: { gap: 8 },
    app: {
        minHeight: MIN_TOUCH_TARGET + 4,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: 16,
        borderRadius: 14,
    },
    appLabel: { fontSize: 16, fontWeight: "600" },
    error: { fontSize: 14 },
});
