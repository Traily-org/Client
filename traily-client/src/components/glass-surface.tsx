import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import {
    Platform,
    View,
    type ColorValue,
    type StyleProp,
    type ViewStyle,
} from "react-native";

import {
    type ColorScheme,
    themeColors,
    withAlpha,
} from "@/constants/theme-colors";
import { useResolvedColorScheme } from "@/hooks/use-theme-colors";

// Real Liquid Glass needs iOS 26+. Elsewhere it's faked with frosted glass:
// translucent fill, bright rim, soft drop shadow, plus a backdrop blur on
// web. Android (and older iOS) get no blur, which can't see through the
// native map surface: the map only shows faintly through the fill.
const NATIVE_GLASS = Platform.OS === "ios" && isLiquidGlassAvailable();
const IS_WEB = Platform.OS === "web";

/**
 * Opacity of the frosted fill and of the secondary ink on it. Chosen so the
 * content stays readable (WCAG AA, 4.5:1) whatever the map shows under the
 * glass, from a white road to a dark forest: glass-surface-contrast.test.ts
 * checks it.
 */
export const GLASS_OPACITY = {
    /**
     * Frosted fill. The same on web: the blur evens out the map but doesn't
     * lighten a dark one.
     */
    fill: 0.9,
    /** Secondary text and icons. */
    inkMuted: 0.7,
} as const;

interface GlassLook {
    /** Frosted pane, where there is no Liquid Glass. */
    fallback: ViewStyle;
    /** Rim of a tinted pane, where there is no Liquid Glass. */
    tintedRim: string;
    /** Layer that brightens a glass button under the finger. */
    pressedHighlight: string;
    /** Text and icons on the glass. */
    ink: string;
    /** Secondary text and icons on the glass. */
    inkMuted: string;
}

// The glass follows the theme, like the rest of the app: frosted white in
// light, frosted navy in dark. Its rim and highlight stay a light edge in
// both, as light catches the edge of real glass.
function glassLook(scheme: ColorScheme): GlassLook {
    const colors = themeColors[scheme];
    const light = scheme === "light";
    const edge = light ? colors.surface : colors.foreground;
    return {
        fallback: {
            backgroundColor: withAlpha(colors.surface, GLASS_OPACITY.fill),
            borderWidth: 1,
            borderColor: withAlpha(edge, light ? 0.85 : 0.14),
            boxShadow: `0px 4px 18px ${withAlpha(colors.shadow, light ? 0.16 : 0.4)}, inset 0px 1px 0px ${withAlpha(edge, light ? 0.9 : 0.12)}`,
        },
        tintedRim: withAlpha(edge, light ? 0.45 : 0.22),
        pressedHighlight: withAlpha(edge, light ? 0.35 : 0.12),
        ink: colors.foreground,
        inkMuted: withAlpha(colors.foreground, GLASS_OPACITY.inkMuted),
    };
}

const GLASS_LOOKS: Record<ColorScheme, GlassLook> = {
    light: glassLook("light"),
    dark: glassLook("dark"),
};

/**
 * Under the dark Liquid Glass, which lets the map through: a light map
 * (snow, white roads) would show behind its light ink. This backing evens
 * it out as the frosted fill does, so the same contrast holds.
 */
const DARK_NATIVE_BACKING: ViewStyle = {
    backgroundColor: withAlpha(themeColors.dark.surface, GLASS_OPACITY.fill),
};

/** Look of the glass in the current color scheme. */
function useGlassLook(): GlassLook {
    return GLASS_LOOKS[useResolvedColorScheme()];
}

/** Colors of the content laid on the glass, in the current color scheme. */
export function useGlassColors(): Pick<
    GlassLook,
    "ink" | "inkMuted" | "pressedHighlight"
> {
    return useGlassLook();
}

// Not in React Native's style types, but react-native-web passes it through.
const WEB_BLUR = { backdropFilter: "blur(20px) saturate(180%)" } as ViewStyle;

interface GlassSurfaceProps {
    /**
     * Position, size and border radii of the glass pane, laid out of the
     * flow (e.g. `absoluteFill`): the dark Liquid Glass stacks a backing
     * under it.
     */
    style?: StyleProp<ViewStyle>;
    /** Colored glass, to make a primary action stand out. */
    tint?: ColorValue;
}

/** Glass pane to lay behind a control's content, light or dark with the theme. */
export function GlassSurface({ style, tint }: GlassSurfaceProps) {
    const scheme = useResolvedColorScheme();
    const look = GLASS_LOOKS[scheme];
    if (NATIVE_GLASS) {
        const glass = (
            <GlassView
                glassEffectStyle="regular"
                colorScheme={scheme}
                tintColor={tint}
                style={style}
            />
        );
        // A tint is opaque enough to carry its own ink.
        if (scheme === "light" || tint !== undefined) return glass;
        return (
            <>
                <View style={[style, DARK_NATIVE_BACKING]} />
                {glass}
            </>
        );
    }
    return (
        <View
            style={[
                look.fallback,
                IS_WEB && WEB_BLUR,
                tint !== undefined && {
                    backgroundColor: tint,
                    borderColor: look.tintedRim,
                },
                style,
            ]}
        />
    );
}
