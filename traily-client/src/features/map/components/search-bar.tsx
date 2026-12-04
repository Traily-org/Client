import * as Haptics from "expo-haptics";
import { useRef, useState } from "react";
import {
    Pressable,
    StyleSheet,
    TextInput,
    View,
    type TextStyle,
} from "react-native";
import Animated, {
    FadeIn,
    FadeOut,
    interpolate,
    useAnimatedReaction,
    useAnimatedStyle,
    type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { GlassSurface, useGlassColors } from "@/components/glass-surface";
import { Icon } from "@/components/icon";
import { withAlpha } from "@/constants/theme-colors";
import { usePressed } from "@/hooks/use-pressed";
import { useThemeColors } from "@/hooks/use-theme-colors";

export const SEARCH_HEIGHT = 52;
/** Room of the magnifier or back arrow, before the text. */
const LEADING_SIZE = 40;
/** What's left of it once a panel covers the results and hides the arrow. */
const COVERED_LEADING_SIZE = 8;

// Not in React Native's style types, but react-native-web passes it through
// to drop the browser's focus ring.
const NO_WEB_OUTLINE = { outlineStyle: "none" } as unknown as TextStyle;

interface SearchBarProps {
    query: string;
    onChangeQuery: (query: string) => void;
    /** Whether the search panel is open. */
    open: boolean;
    /** 0 → 1 as the search panel opens. */
    openProgress: SharedValue<number>;
    onOpen: () => void;
    onClose: () => void;
    /** Every focus of the field, the panel open or not. */
    onFocus?: () => void;
    /** 0 → 1 as a panel opens over the results: hides the back arrow. */
    coverProgress?: SharedValue<number>;
}

/**
 * Glass search pill. Focusing it opens the search panel: the pill turns
 * into a white field on the panel and its magnifier into a back arrow that
 * closes the panel. A clear button fades in as soon as there is text.
 */
export function SearchBar({
    query,
    onChangeQuery,
    open,
    openProgress,
    onOpen,
    onClose,
    onFocus,
    coverProgress,
}: SearchBarProps) {
    const inputRef = useRef<TextInput>(null);
    // Glass over the map; once the panel is open, a field on the panel.
    // Both follow the theme, so the text keeps its color as it opens.
    const colors = useThemeColors();
    const { ink, inkMuted } = useGlassColors();
    const clearPress = usePressed();

    const frostStyle = useAnimatedStyle(() => ({
        opacity: openProgress.get(),
    }));
    const searchIconStyle = useAnimatedStyle(() => ({
        opacity: 1 - openProgress.get(),
    }));
    const backIconStyle = useAnimatedStyle(() => {
        const cover = coverProgress?.get() ?? 0;
        return {
            opacity: openProgress.get() * (1 - cover),
            transform: [{ translateX: -8 * cover }, { scale: 1 - 0.3 * cover }],
        };
    });
    // The arrow's room closes as it fades: the text slides to the left.
    const leadingSlotStyle = useAnimatedStyle(() => ({
        width: interpolate(
            coverProgress?.get() ?? 0,
            [0, 1],
            [LEADING_SIZE, COVERED_LEADING_SIZE],
        ),
    }));
    // The hidden arrow must not close the search under the finger.
    const [covered, setCovered] = useState(false);
    useAnimatedReaction(
        () => (coverProgress?.get() ?? 0) > 0.5,
        (isCovered, wasCovered) => {
            if (isCovered !== wasCovered) scheduleOnRN(setCovered, isCovered);
        },
    );

    function handleFocus() {
        onFocus?.();
        if (open) return;
        void Haptics.selectionAsync();
        onOpen();
    }

    function handleLeadingPress() {
        if (!open) {
            inputRef.current?.focus();
            return;
        }
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        inputRef.current?.blur();
        onClose();
    }

    function handleClear() {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onChangeQuery("");
        inputRef.current?.focus();
    }

    return (
        <View style={styles.bar}>
            <GlassSurface style={[StyleSheet.absoluteFill, styles.round]} />
            <Animated.View
                style={[
                    StyleSheet.absoluteFill,
                    styles.round,
                    { backgroundColor: withAlpha(colors.surface, 0.92) },
                    frostStyle,
                ]}
            />
            <Animated.View style={[styles.leadingSlot, leadingSlotStyle]}>
                <Pressable
                    onPress={handleLeadingPress}
                    disabled={open && covered}
                    accessibilityRole="button"
                    accessibilityLabel={
                        open ? "Fermer la recherche" : "Rechercher"
                    }
                    hitSlop={6}
                    style={styles.leading}
                >
                    <Animated.View
                        style={[styles.leadingIcon, searchIconStyle]}
                    >
                        <Icon
                            ios="magnifyingglass"
                            material="search"
                            size={22}
                            color={inkMuted}
                        />
                    </Animated.View>
                    <Animated.View style={[styles.leadingIcon, backIconStyle]}>
                        <Icon
                            ios="chevron.left"
                            material="arrow_back"
                            size={22}
                            color={ink}
                        />
                    </Animated.View>
                </Pressable>
            </Animated.View>
            <TextInput
                ref={inputRef}
                value={query}
                onChangeText={onChangeQuery}
                onFocus={handleFocus}
                placeholder="Rechercher un sentier, une espèce…"
                placeholderTextColor={inkMuted}
                returnKeyType="search"
                style={[styles.input, { color: ink }, NO_WEB_OUTLINE]}
            />
            {query.length > 0 && (
                <Animated.View
                    entering={FadeIn.duration(150)}
                    exiting={FadeOut.duration(120)}
                >
                    <Pressable
                        onPress={handleClear}
                        {...clearPress.pressHandlers}
                        accessibilityRole="button"
                        accessibilityLabel="Effacer la recherche"
                        hitSlop={8}
                        style={[
                            styles.clear,
                            {
                                backgroundColor: withAlpha(ink, 0.08),
                                opacity: clearPress.pressed ? 0.6 : 1,
                            },
                        ]}
                    >
                        <Icon
                            ios="xmark"
                            material="close"
                            size={16}
                            color={ink}
                        />
                    </Pressable>
                </Animated.View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    bar: {
        height: SEARCH_HEIGHT,
        flexDirection: "row",
        alignItems: "center",
        paddingLeft: 6,
        paddingRight: 10,
    },
    round: { borderRadius: SEARCH_HEIGHT / 2 },
    // Clips the faded arrow while the room closes.
    leadingSlot: { height: LEADING_SIZE, overflow: "hidden" },
    leading: { width: LEADING_SIZE, height: LEADING_SIZE },
    leadingIcon: {
        ...StyleSheet.absoluteFill,
        alignItems: "center",
        justifyContent: "center",
    },
    input: {
        // Already the default on native; on web, keeps the <input> painted
        // above the absolutely positioned glass instead of under it.
        position: "relative",
        flex: 1,
        alignSelf: "stretch",
        marginLeft: 4,
        fontSize: 16,
        // Android pads a TextInput top and bottom by default, which clipped
        // the text in the bar: the whole height goes to the centered text.
        paddingVertical: 0,
        textAlignVertical: "center",
    },
    clear: {
        width: 28,
        height: 28,
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
    },
});
