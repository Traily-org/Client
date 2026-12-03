import { Image } from "expo-image";
import {
    type AccessibilityActionEvent,
    type AccessibilityActionInfo,
    StyleSheet,
    Text,
    View,
} from "react-native";

import { GlassButton } from "@/components/glass-button";
import { useGlassColors } from "@/components/glass-surface";
import { Icon } from "@/components/icon";
import { useThemeColors } from "@/hooks/use-theme-colors";

import { formatDistance, formatDuration } from "../services/trail-format";
import type { Trail } from "../types";
import { DIFFICULTY } from "./trail-difficulty";

const RADIUS = 22;
const COVER_SIZE = 80;
/**
 * Larger system text sizes stop here, so that the name and the figures
 * still fit on the card.
 */
const MAX_FONT_SCALE = 1.3;

interface TrailPreviewCardProps {
    trail: Trail;
    onPress: () => void;
    /** Screen reader actions besides opening: the preview's swipes. */
    accessibilityActions?: AccessibilityActionInfo[];
    onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
}

/**
 * Glass card of a trail touched on the map, read at a glance: the photo with
 * the difficulty on it, the name, then distance, elevation gain and
 * duration, each with its label. The map already shows where the trail is
 * and its shape, so neither the place nor the sketch are repeated.
 */
export function TrailPreviewCard({
    trail,
    onPress,
    accessibilityActions,
    onAccessibilityAction,
}: TrailPreviewCardProps) {
    const colors = useThemeColors();
    const { ink, inkMuted } = useGlassColors();
    const difficulty = DIFFICULTY[trail.difficulty];

    const figures = [
        {
            label: "Distance",
            value: formatDistance(trail.distanceKm),
            spoken: formatDistance(trail.distanceKm),
        },
        {
            label: "Dénivelé",
            value: `${trail.elevationGainM} m`,
            spoken: `${trail.elevationGainM} m de dénivelé positif`,
        },
    ];
    if (trail.durationMin !== null) {
        const duration = formatDuration(trail.durationMin);
        figures.push({ label: "Durée", value: duration, spoken: duration });
    }
    const accessibilityLabel = [
        trail.name,
        difficulty.label,
        ...figures.map((figure) => figure.spoken),
    ].join(", ");

    return (
        <GlassButton
            accessibilityLabel={accessibilityLabel}
            accessibilityHint="Ouvre la fiche du sentier."
            accessibilityActions={accessibilityActions}
            onAccessibilityAction={onAccessibilityAction}
            radius={RADIUS}
            pressedScale={0.98}
            haptic={null}
            onPress={onPress}
            style={styles.card}
        >
            {/* The icon shows until the photo has loaded. */}
            <View
                style={[
                    styles.cover,
                    { backgroundColor: colors[difficulty.tint] },
                ]}
            >
                <Icon
                    ios="mountain.2.fill"
                    material="landscape"
                    size={30}
                    color={colors[difficulty.color]}
                />
                <Image
                    source={{ uri: trail.cover.url }}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    transition={200}
                />
                <View
                    style={[
                        styles.difficulty,
                        { backgroundColor: colors[difficulty.tint] },
                    ]}
                >
                    <Text
                        style={[
                            styles.difficultyText,
                            { color: colors[difficulty.color] },
                        ]}
                        maxFontSizeMultiplier={MAX_FONT_SCALE}
                    >
                        {difficulty.label}
                    </Text>
                </View>
            </View>
            <View style={styles.body}>
                <Text
                    style={[styles.name, { color: ink }]}
                    numberOfLines={2}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                    maxFontSizeMultiplier={MAX_FONT_SCALE}
                >
                    {trail.name}
                </Text>
                <View style={styles.figures}>
                    {figures.map((figure) => (
                        <View key={figure.label}>
                            <Text
                                style={[styles.value, { color: ink }]}
                                maxFontSizeMultiplier={MAX_FONT_SCALE}
                            >
                                {figure.value}
                            </Text>
                            <Text
                                style={[styles.label, { color: inkMuted }]}
                                maxFontSizeMultiplier={MAX_FONT_SCALE}
                            >
                                {figure.label}
                            </Text>
                        </View>
                    ))}
                </View>
            </View>
        </GlassButton>
    );
}

const styles = StyleSheet.create({
    card: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        padding: 10,
    },
    cover: {
        width: COVER_SIZE,
        height: COVER_SIZE,
        borderRadius: 16,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
    },
    difficulty: {
        position: "absolute",
        left: 5,
        bottom: 5,
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderRadius: 8,
    },
    difficultyText: { fontSize: 11, fontWeight: "700" },
    body: { flex: 1, gap: 8 },
    name: { fontSize: 16, fontWeight: "700", lineHeight: 20 },
    // Wraps rather than cutting a figure, should the card be too narrow.
    figures: { flexDirection: "row", flexWrap: "wrap", columnGap: 16 },
    value: { fontSize: 15, fontWeight: "700" },
    label: { fontSize: 11 },
});
