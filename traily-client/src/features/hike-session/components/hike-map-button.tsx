import { type ComponentProps, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
    FadeIn,
    FadeOut,
    ZoomIn,
    ZoomOut,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GlassButton } from "@/components/glass-button";
import {
    GlassSurface,
    ON_GLASS,
    ON_GLASS_MUTED,
} from "@/components/glass-surface";
import { Icon } from "@/components/icon";
import { ENTER_DURATION } from "@/constants/motion";

/** Above the 44 px minimum touch target. */
const SIZE = 52;
/** Room between the lowest button and the corner button below it. */
const GAP = 28;
/** Room between two stacked buttons. */
const STACK_GAP = 12;
const SIDE = 12;
/** Room between the button and its tip. */
const TIP_GAP = 8;
const TIP_MAX_WIDTH = 220;
const TIP_RADIUS = 14;
/** How long the tip stays after a long press, in ms. */
const TIP_DURATION = 2500;

type IconProps = ComponentProps<typeof Icon>;

interface HikeMapButtonProps {
    visible: boolean;
    /** Height of the map's corner buttons, to sit above the right one. */
    cornerButtonSize: number;
    /** Place in the stack above the corner button, 0 being the lowest. */
    level: number;
    /** What the button is, shown in its tip and read by the screen reader. */
    label: string;
    /** What pressing it does, shown in its tip and read after the label. */
    hint: string;
    ios: IconProps["ios"];
    material: IconProps["material"];
    onPress: () => void;
}

/**
 * Round glass button stacked above the bottom right corner of the map
 * during a hike. A long press shows a tip on its left, saying what it
 * does.
 */
export function HikeMapButton({
    visible,
    cornerButtonSize,
    level,
    label,
    hint,
    ios,
    material,
    onPress,
}: HikeMapButtonProps) {
    const insets = useSafeAreaInsets();
    // Counts the long presses: each one shows the tip for its full time.
    const [tipShownAt, setTipShownAt] = useState(0);
    const [tipVisible, setTipVisible] = useState(false);

    useEffect(() => {
        if (!tipVisible) return;
        const timer = setTimeout(() => setTipVisible(false), TIP_DURATION);
        return () => clearTimeout(timer);
    }, [tipVisible, tipShownAt]);

    if (!visible) return null;

    return (
        <Animated.View
            entering={ZoomIn.duration(ENTER_DURATION)}
            exiting={ZoomOut.duration(ENTER_DURATION / 2)}
            style={[
                styles.container,
                {
                    bottom:
                        insets.bottom +
                        cornerButtonSize +
                        GAP +
                        level * (SIZE + STACK_GAP),
                },
            ]}
        >
            {tipVisible && (
                <Animated.View
                    entering={FadeIn.duration(ENTER_DURATION / 2)}
                    exiting={FadeOut.duration(ENTER_DURATION / 2)}
                    // Read with the button: the tip only shows its hint.
                    importantForAccessibility="no-hide-descendants"
                    accessibilityElementsHidden
                    style={styles.tip}
                >
                    <GlassSurface
                        style={[StyleSheet.absoluteFill, styles.tipShape]}
                    />
                    <Text style={[styles.tipLabel, { color: ON_GLASS }]}>
                        {label}
                    </Text>
                    <Text style={[styles.tipHint, { color: ON_GLASS_MUTED }]}>
                        {hint}
                    </Text>
                </Animated.View>
            )}
            <View>
                <GlassButton
                    accessibilityLabel={label}
                    accessibilityHint={hint}
                    radius={SIZE / 2}
                    pressedScale={0.9}
                    onPress={onPress}
                    onLongPress={() => {
                        setTipVisible(true);
                        setTipShownAt((count) => count + 1);
                    }}
                    style={styles.button}
                >
                    <Icon
                        ios={ios}
                        material={material}
                        size={22}
                        color={ON_GLASS}
                    />
                </GlassButton>
            </View>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    container: {
        position: "absolute",
        right: SIDE,
        flexDirection: "row",
        alignItems: "center",
        gap: TIP_GAP,
    },
    button: {
        width: SIZE,
        height: SIZE,
        alignItems: "center",
        justifyContent: "center",
    },
    tip: {
        maxWidth: TIP_MAX_WIDTH,
        paddingHorizontal: 12,
        paddingVertical: 8,
        gap: 2,
    },
    tipShape: { borderRadius: TIP_RADIUS },
    tipLabel: { fontSize: 14, fontWeight: "600" },
    tipHint: { fontSize: 12 },
});
