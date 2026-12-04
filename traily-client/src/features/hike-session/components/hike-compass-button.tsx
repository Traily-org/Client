import { StyleSheet, View } from "react-native";
import Animated, {
    type SharedValue,
    useAnimatedStyle,
    ZoomIn,
    ZoomOut,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GlassButton } from "@/components/glass-button";
import { useGlassColors } from "@/components/glass-surface";
import { ENTER_DURATION } from "@/constants/motion";
import { type HikeOrientation, useBelowTopBar } from "@/features/map";
import { useThemeColors } from "@/hooks/use-theme-colors";

/** As big as the settings button above it. */
const SIZE = 44;
const SIDE = 16;
/** Each half of the needle: a triangle this wide and this long. */
const NEEDLE_WIDTH = 10;
const NEEDLE_HALF = 12;

const MODE_LABEL: Record<HikeOrientation, string> = {
    heading: "dans le sens de la marche",
    north: "nord en haut",
};

interface HikeCompassButtonProps {
    /** Orientation of a running hike's map, null outside a running hike. */
    orientation: HikeOrientation | null;
    /** Whether the camera follows the walker, or was moved by hand. */
    following: boolean;
    /** The map's bearing, which turns the needle to the north. */
    bearing: SharedValue<number>;
    onPress: () => void;
}

/**
 * Compass under the settings button, as in Google Maps: its needle points
 * north on the map. During a running hike, a touch turns the map north up
 * or back towards the way ahead; once the map was moved or turned by hand,
 * it follows the walker again in that last orientation. Otherwise, a touch
 * turns the map north up.
 */
export function HikeCompassButton({
    orientation,
    following,
    bearing,
    onPress,
}: HikeCompassButtonProps) {
    const insets = useSafeAreaInsets();
    const top = useBelowTopBar();
    const colors = useThemeColors();
    const { inkMuted } = useGlassColors();

    const needleStyle = useAnimatedStyle(() => ({
        transform: [{ rotate: `${-bearing.get()}deg` }],
    }));

    let label = "Boussole";
    let hint = "Met la carte nord en haut.";
    if (orientation) {
        label = `Boussole, carte ${MODE_LABEL[orientation]}`;
        if (!following) {
            hint = `Reprend le suivi, carte ${MODE_LABEL[orientation]}.`;
        } else if (orientation === "north") {
            hint = "Oriente la carte dans le sens de la marche.";
        }
    }

    return (
        <Animated.View
            entering={ZoomIn.duration(ENTER_DURATION)}
            exiting={ZoomOut.duration(ENTER_DURATION / 2)}
            style={[styles.container, { top, right: insets.right + SIDE }]}
        >
            <GlassButton
                accessibilityLabel={label}
                accessibilityHint={hint}
                radius={SIZE / 2}
                pressedScale={0.9}
                onPress={onPress}
                style={styles.button}
            >
                <Animated.View style={[styles.needle, needleStyle]}>
                    <View
                        style={[
                            styles.north,
                            { borderBottomColor: colors.danger },
                        ]}
                    />
                    <View
                        style={[styles.south, { borderTopColor: inkMuted }]}
                    />
                </Animated.View>
            </GlassButton>
        </Animated.View>
    );
}

// Each half is a triangle drawn with borders: two clear sides around a
// colored base.
const half = {
    width: 0,
    height: 0,
    borderLeftWidth: NEEDLE_WIDTH / 2,
    borderRightWidth: NEEDLE_WIDTH / 2,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
} as const;

const styles = StyleSheet.create({
    container: { position: "absolute" },
    button: {
        width: SIZE,
        height: SIZE,
        alignItems: "center",
        justifyContent: "center",
    },
    needle: { alignItems: "center" },
    north: { ...half, borderBottomWidth: NEEDLE_HALF },
    south: { ...half, borderTopWidth: NEEDLE_HALF },
});
