import { Image } from "expo-image";
import type { ComponentType } from "react";
import {
    type AccessibilityActionEvent,
    type AccessibilityActionInfo,
    type ColorValue,
    StyleSheet,
    Text,
    View,
} from "react-native";

import { GlassButton } from "@/components/glass-button";
import { useGlassColors } from "@/components/glass-surface";
import { Icon } from "@/components/icon";
import { mapOverlayColors, withAlpha } from "@/constants/theme-colors";
import { useThemeColors } from "@/hooks/use-theme-colors";

import { formatDistance, formatDuration } from "../services/trail-format";
import type { Trail } from "../types";
import { DIFFICULTY } from "./trail-difficulty";
import {
    DifficultyGlyph,
    DistanceGlyph,
    DurationGlyph,
    ElevationGlyph,
} from "./trail-glyphs";

const RADIUS = 22;
const COVER_WIDTH = 80;
/**
 * Larger system text sizes stop here, so that the name and the figures
 * still fit on the card.
 */
const MAX_FONT_SCALE = 1.3;

interface TrailCardProps {
    trail: Trail;
    onPress: () => void;
    /** Screen reader actions besides opening, e.g. the preview's swipes. */
    accessibilityActions?: AccessibilityActionInfo[];
    onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
}

/**
 * Glass card of a trail, read at a glance, in the search results and the
 * preview of a trail touched on the map: the photo with the difficulty's
 * shape in its corner, the name, then distance, elevation gain and
 * duration, each with its icon, and the difficulty again in words. The trail sheet tells the rest.
 */
export function TrailCard({
    trail,
    onPress,
    accessibilityActions,
    onAccessibilityAction,
}: TrailCardProps) {
    const colors = useThemeColors();
    const { ink, inkMuted } = useGlassColors();
    const difficulty = DIFFICULTY[trail.difficulty];

    const figures: {
        Glyph: ComponentType<{ size: number; color: ColorValue }>;
        value: string;
        spoken: string;
    }[] = [
        {
            Glyph: DistanceGlyph,
            value: formatDistance(trail.distanceKm),
            spoken: formatDistance(trail.distanceKm),
        },
        {
            Glyph: ElevationGlyph,
            value: `${trail.elevationGainM} m`,
            spoken: `${trail.elevationGainM} m de dénivelé positif`,
        },
    ];
    if (trail.durationMin !== null) {
        const duration = formatDuration(trail.durationMin);
        figures.push({
            Glyph: DurationGlyph,
            value: duration,
            spoken: duration,
        });
    }
    const accessibilityLabel = [
        trail.name,
        `difficulté ${difficulty.label.toLowerCase()}`,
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
                {/* A marker on a post: fixed colors, on any photo. */}
                <View
                    style={[
                        styles.marker,
                        {
                            backgroundColor: mapOverlayColors.surface,
                            boxShadow: `0px 1px 2px ${withAlpha(mapOverlayColors.shadow, 0.2)}`,
                        },
                    ]}
                >
                    <DifficultyGlyph
                        difficulty={trail.difficulty}
                        size={11}
                        color={mapOverlayColors[difficulty.color]}
                    />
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
                {/* Wraps rather than cutting, should the card be too narrow. */}
                <View style={styles.row}>
                    {figures.map(({ Glyph, value }) => (
                        <View key={value} style={styles.inline}>
                            <Glyph size={15} color={inkMuted} />
                            <Text
                                style={[styles.value, { color: ink }]}
                                maxFontSizeMultiplier={MAX_FONT_SCALE}
                            >
                                {value}
                            </Text>
                        </View>
                    ))}
                    {/* Recalls what the photo's marker means. */}
                    <View style={styles.inline}>
                        <DifficultyGlyph
                            difficulty={trail.difficulty}
                            size={11}
                            color={colors[difficulty.color]}
                        />
                        <Text
                            style={[
                                styles.difficulty,
                                { color: colors[difficulty.color] },
                            ]}
                            maxFontSizeMultiplier={MAX_FONT_SCALE}
                        >
                            {difficulty.label}
                        </Text>
                    </View>
                </View>
            </View>
        </GlassButton>
    );
}

const styles = StyleSheet.create({
    card: {
        flexDirection: "row",
        gap: 12,
        padding: 10,
    },
    // As tall as the card, at least square.
    cover: {
        width: COVER_WIDTH,
        minHeight: COVER_WIDTH,
        borderRadius: 16,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
    },
    marker: {
        position: "absolute",
        top: 5,
        left: 5,
        width: 17,
        height: 17,
        borderRadius: 8.5,
        alignItems: "center",
        justifyContent: "center",
    },
    body: { flex: 1, gap: 8, justifyContent: "center" },
    name: { fontSize: 16, fontWeight: "700", lineHeight: 20 },
    row: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 12,
        rowGap: 4,
    },
    inline: { flexDirection: "row", alignItems: "center", gap: 4 },
    value: { fontSize: 14, fontWeight: "700" },
    difficulty: { fontSize: 13, fontWeight: "600" },
});
