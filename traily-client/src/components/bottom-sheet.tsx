import { type ComponentProps, type ReactNode, useEffect } from "react";
import { BackHandler, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
    FadeIn,
    FadeOut,
    SlideInDown,
    SlideOutDown,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { withAlpha } from "@/constants/theme-colors";
import { useThemeColors } from "@/hooks/use-theme-colors";

import { Icon } from "./icon";

const SHEET_ENTER_MS = 260;
const SHEET_EXIT_MS = 200;

type IconProps = ComponentProps<typeof Icon>;

interface BottomSheetProps {
    visible: boolean;
    title: string;
    subtitle?: string;
    ios: IconProps["ios"];
    material: IconProps["material"];
    /** A tap beside the sheet or Android's back button. */
    onClose: () => void;
    children: ReactNode;
}

/**
 * Sheet at the bottom of the screen, laid over it (not a `Modal`, whose
 * Android window stops short of the screen's bottom edge). Placed last in
 * the screen, to cover the rest.
 */
export function BottomSheet({
    visible,
    title,
    subtitle,
    ios,
    material,
    onClose,
    children,
}: BottomSheetProps) {
    const insets = useSafeAreaInsets();
    const colors = useThemeColors();

    useEffect(() => {
        if (!visible) return;
        const subscription = BackHandler.addEventListener(
            "hardwareBackPress",
            () => {
                onClose();
                return true;
            },
        );
        return () => subscription.remove();
    }, [visible, onClose]);

    return (
        // Always there, the sheet and its veil slide and fade out.
        <View style={styles.root}>
            {visible && (
                <>
                    <Animated.View
                        entering={FadeIn.duration(SHEET_ENTER_MS)}
                        exiting={FadeOut.duration(SHEET_EXIT_MS)}
                        style={[
                            StyleSheet.absoluteFill,
                            { backgroundColor: withAlpha(colors.shadow, 0.45) },
                        ]}
                    >
                        <Pressable
                            onPress={onClose}
                            accessible={false}
                            importantForAccessibility="no"
                            style={StyleSheet.absoluteFill}
                        />
                    </Animated.View>
                    <Animated.View
                        entering={SlideInDown.duration(SHEET_ENTER_MS)}
                        exiting={SlideOutDown.duration(SHEET_EXIT_MS)}
                        accessibilityViewIsModal
                        style={[
                            styles.sheet,
                            {
                                backgroundColor: colors.surface,
                                paddingBottom: insets.bottom + 16,
                            },
                        ]}
                    >
                        <View
                            style={[
                                styles.handle,
                                { backgroundColor: colors.separator },
                            ]}
                        />
                        <View style={styles.header}>
                            <View
                                style={[
                                    styles.headerIcon,
                                    {
                                        backgroundColor: withAlpha(
                                            colors.accent,
                                            0.14,
                                        ),
                                    },
                                ]}
                            >
                                <Icon
                                    ios={ios}
                                    material={material}
                                    size={22}
                                    color={colors.accent}
                                />
                            </View>
                            <View style={styles.headerText}>
                                <Text
                                    accessibilityRole="header"
                                    style={[
                                        styles.title,
                                        { color: colors.foreground },
                                    ]}
                                >
                                    {title}
                                </Text>
                                <Text
                                    numberOfLines={1}
                                    style={[
                                        styles.subtitle,
                                        { color: colors["foreground-muted"] },
                                    ]}
                                >
                                    {subtitle}
                                </Text>
                            </View>
                        </View>
                        {children}
                    </Animated.View>
                </>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    root: {
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        justifyContent: "flex-end",
        // Lets the screen through while no sheet shows.
        pointerEvents: "box-none",
    },
    sheet: {
        gap: 14,
        paddingHorizontal: 20,
        paddingTop: 8,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
    },
    handle: {
        alignSelf: "center",
        width: 36,
        height: 5,
        borderRadius: 3,
        marginBottom: 4,
    },
    header: { flexDirection: "row", alignItems: "center", gap: 12 },
    headerIcon: {
        width: 44,
        height: 44,
        borderRadius: 12,
        alignItems: "center",
        justifyContent: "center",
    },
    headerText: { flex: 1, gap: 2 },
    title: { fontSize: 18, fontWeight: "700" },
    subtitle: { fontSize: 14 },
});
