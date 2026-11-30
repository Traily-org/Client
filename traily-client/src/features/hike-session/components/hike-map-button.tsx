import type { ComponentProps } from "react";
import { StyleSheet } from "react-native";
import Animated, { ZoomIn, ZoomOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GlassButton } from "@/components/glass-button";
import { ON_GLASS } from "@/components/glass-surface";
import { Icon } from "@/components/icon";
import { ENTER_DURATION } from "@/constants/motion";

/** Above the 44 px minimum touch target. */
const SIZE = 52;
/** Room between the lowest button and the corner button below it. */
const GAP = 28;
/** Room between two stacked buttons. */
const STACK_GAP = 12;
const SIDE = 12;

type IconProps = ComponentProps<typeof Icon>;

interface HikeMapButtonProps {
    visible: boolean;
    /** Height of the map's corner buttons, to sit above the right one. */
    cornerButtonSize: number;
    /** Place in the stack above the corner button, 0 being the lowest. */
    level: number;
    /** Read by the screen reader. */
    label: string;
    ios: IconProps["ios"];
    material: IconProps["material"];
    onPress: () => void;
}

/**
 * Round glass button stacked above the bottom right corner of the map
 * during a hike.
 */
export function HikeMapButton({
    visible,
    cornerButtonSize,
    level,
    label,
    ios,
    material,
    onPress,
}: HikeMapButtonProps) {
    const insets = useSafeAreaInsets();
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
            <GlassButton
                accessibilityLabel={label}
                radius={SIZE / 2}
                pressedScale={0.9}
                onPress={onPress}
                style={styles.button}
            >
                <Icon
                    ios={ios}
                    material={material}
                    size={22}
                    color={ON_GLASS}
                />
            </GlassButton>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    container: { position: "absolute", right: SIDE },
    button: {
        width: SIZE,
        height: SIZE,
        alignItems: "center",
        justifyContent: "center",
    },
});
