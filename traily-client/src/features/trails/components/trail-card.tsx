import { Image } from "expo-image";
import {
    type AccessibilityActionEvent,
    type AccessibilityActionInfo,
    Pressable,
    StyleSheet,
    Text,
    View,
} from "react-native";
import Animated, {
    useAnimatedStyle,
    useSharedValue,
    withTiming,
} from "react-native-reanimated";

import { Icon } from "@/components/icon";
import { PRESS_IN, PRESS_OUT } from "@/constants/motion";
import { withAlpha } from "@/constants/theme-colors";
import { useThemeColors } from "@/hooks/use-theme-colors";

import { formatDistance, formatDuration } from "../services/trail-format";
import type { Trail } from "../types";
import { DIFFICULTY } from "./trail-difficulty";
import { TrailSketch } from "./trail-sketch";

interface TrailCardProps {
    trail: Trail;
    onPress: () => void;
    /** Screen reader actions besides opening, e.g. the preview's swipes. */
    accessibilityActions?: AccessibilityActionInfo[];
    onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
}

/**
 * Horizontal trail card: cover on the left, name and key figures in the
 * middle, a sketch of the route on the right.
 */
export function TrailCard({
    trail,
    onPress,
    accessibilityActions,
    onAccessibilityAction,
}: TrailCardProps) {
    const pressed = useSharedValue(0);
    const pressStyle = useAnimatedStyle(() => ({
        transform: [{ scale: 1 - 0.02 * pressed.get() }],
    }));
    const difficulty = DIFFICULTY[trail.difficulty];
    const colors = useThemeColors();

    return (
        <Pressable
            onPress={onPress}
            onPressIn={() => pressed.set(withTiming(1, PRESS_IN))}
            onPressOut={() => pressed.set(withTiming(0, PRESS_OUT))}
            accessibilityRole="button"
            accessibilityLabel={trail.name}
            accessibilityActions={accessibilityActions}
            onAccessibilityAction={onAccessibilityAction}
        >
            <Animated.View
                style={[
                    styles.card,
                    {
                        backgroundColor: colors.surface,
                        boxShadow: `0px 2px 12px ${withAlpha(colors.shadow, 0.08)}`,
                    },
                    pressStyle,
                ]}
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
                </View>
                <View style={styles.body}>
                    <Text
                        style={[styles.name, { color: colors.foreground }]}
                        numberOfLines={2}
                    >
                        {trail.name}
                    </Text>
                    <Text
                        style={[
                            styles.location,
                            { color: colors["foreground-muted"] },
                        ]}
                        numberOfLines={1}
                    >
                        {trail.location}
                        <Text style={{ color: colors[difficulty.color] }}>
                            {"  ·  "}
                            {difficulty.label}
                        </Text>
                    </Text>
                    <Text
                        style={[
                            styles.figures,
                            { color: colors["foreground-muted"] },
                        ]}
                        numberOfLines={1}
                    >
                        {formatDistance(trail.distanceKm)} ·{" "}
                        {trail.elevationGainM} m D+
                        {trail.durationMin !== null &&
                            ` · ${formatDuration(trail.durationMin)}`}
                    </Text>
                </View>
                <TrailSketch
                    points={trail.sketch}
                    size={64}
                    color={colors.accent}
                />
            </Animated.View>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    card: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        padding: 10,
        borderRadius: 22,
    },
    cover: {
        width: 84,
        height: 76,
        borderRadius: 16,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
    },
    body: { flex: 1, gap: 3 },
    name: { fontSize: 15, fontWeight: "600" },
    location: { fontSize: 13 },
    figures: { fontSize: 12 },
});
