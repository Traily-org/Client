import * as Haptics from "expo-haptics";
import type { ReactNode } from "react";
import {
    type AccessibilityActionEvent,
    type AccessibilityActionInfo,
    Pressable,
    StyleSheet,
    View,
    type ColorValue,
    type StyleProp,
    type ViewStyle,
} from "react-native";
import Animated, {
    useAnimatedStyle,
    useSharedValue,
    withTiming,
} from "react-native-reanimated";

import { GlassSurface, useGlassColors } from "./glass-surface";
import { PRESS_IN, PRESS_OUT } from "@/constants/motion";

export interface CornerRadii {
    topLeft?: number;
    topRight?: number;
    bottomLeft?: number;
    bottomRight?: number;
}

interface GlassButtonProps {
    accessibilityLabel: string;
    /** What pressing it does, read by the screen reader after the label. */
    accessibilityHint?: string;
    /** Screen reader actions besides pressing. */
    accessibilityActions?: AccessibilityActionInfo[];
    onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
    /** One radius for every corner, or one per corner. */
    radius: number | CornerRadii;
    /** Size, padding and content alignment. */
    style?: StyleProp<ViewStyle>;
    /** Point the button shrinks towards, e.g. the screen corner it sits in. */
    transformOrigin?: ViewStyle["transformOrigin"];
    pressedScale?: number;
    /**
     * Haptic tick on press, or null for none, e.g. on a card that is also
     * swiped: the tick would come at the start of every swipe.
     */
    haptic?: Haptics.ImpactFeedbackStyle | null;
    /** Colored glass, to make a primary action stand out. */
    tint?: ColorValue;
    onPress?: () => void;
    /** A long press, instead of a press, with a stronger haptic tick. */
    onLongPress?: () => void;
    children: ReactNode;
}

function radiusStyle(radius: number | CornerRadii): ViewStyle {
    if (typeof radius === "number") return { borderRadius: radius };
    return {
        borderTopLeftRadius: radius.topLeft,
        borderTopRightRadius: radius.topRight,
        borderBottomLeftRadius: radius.bottomLeft,
        borderBottomRightRadius: radius.bottomRight,
    };
}

/**
 * Glass button that shrinks slightly and brightens under the finger, then
 * settles back, with a haptic tick on press.
 */
export function GlassButton({
    accessibilityLabel,
    accessibilityHint,
    accessibilityActions,
    onAccessibilityAction,
    radius,
    style,
    transformOrigin = "center",
    pressedScale = 0.95,
    haptic = Haptics.ImpactFeedbackStyle.Light,
    tint,
    onPress,
    onLongPress,
    children,
}: GlassButtonProps) {
    const pressed = useSharedValue(0);
    const radii = radiusStyle(radius);
    const { pressedHighlight } = useGlassColors();

    const pressStyle = useAnimatedStyle(() => ({
        transform: [{ scale: 1 - (1 - pressedScale) * pressed.get() }],
    }));
    const highlightStyle = useAnimatedStyle(() => ({
        opacity: pressed.get(),
    }));

    function handlePressIn() {
        if (haptic !== null) void Haptics.impactAsync(haptic);
        pressed.set(withTiming(1, PRESS_IN));
    }

    function handleLongPress() {
        if (!onLongPress) return;
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        onLongPress();
    }

    function handlePressOut() {
        pressed.set(withTiming(0, PRESS_OUT));
    }

    return (
        <Pressable
            onPressIn={handlePressIn}
            onPressOut={handlePressOut}
            onPress={onPress}
            onLongPress={onLongPress ? handleLongPress : undefined}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityHint={accessibilityHint}
            accessibilityActions={accessibilityActions}
            onAccessibilityAction={onAccessibilityAction}
        >
            <Animated.View style={[style, { transformOrigin }, pressStyle]}>
                <GlassSurface
                    style={[StyleSheet.absoluteFill, radii]}
                    tint={tint}
                />
                <View style={[StyleSheet.absoluteFill, radii, styles.clip]}>
                    <Animated.View
                        style={[
                            styles.highlight,
                            { backgroundColor: pressedHighlight },
                            highlightStyle,
                        ]}
                    />
                </View>
                {children}
            </Animated.View>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    clip: { overflow: "hidden", pointerEvents: "none" },
    highlight: StyleSheet.absoluteFill,
});
