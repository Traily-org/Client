import { act, render, renderHook } from "@testing-library/react-native";

import { GLASS_OPACITY, GlassSurface, useGlassColors } from "./glass-surface";
import { themeColors, withAlpha } from "@/constants/theme-colors";
import { setThemePreference } from "@/hooks/use-theme-preference";

describe("glass", () => {
    afterEach(() => {
        act(() => setThemePreference("system"));
    });

    it.each(["light", "dark"] as const)(
        "follows the %s theme, content included",
        (scheme) => {
            act(() => setThemePreference(scheme));
            const colors = themeColors[scheme];

            // Jest renders the iOS 26 Liquid Glass, over a backing in dark.
            const rendered = render(<GlassSurface />).toJSON();
            const glass = Array.isArray(rendered) ? rendered.at(-1) : rendered;
            expect(glass).toHaveProperty("props.colorScheme", scheme);
            expect(Array.isArray(rendered)).toBe(scheme === "dark");

            const { result } = renderHook(() => useGlassColors());
            expect(result.current.ink).toBe(colors.foreground);
            expect(result.current.inkMuted).toBe(
                withAlpha(colors.foreground, GLASS_OPACITY.inkMuted),
            );
        },
    );

    it("lays the dark Liquid Glass over the frosted fill, not over the map", () => {
        act(() => setThemePreference("dark"));
        const rendered = render(<GlassSurface />).toJSON();
        if (!Array.isArray(rendered)) throw new Error("expected a backing");
        expect(rendered[0]).toHaveStyle({
            backgroundColor: withAlpha(
                themeColors.dark.surface,
                GLASS_OPACITY.fill,
            ),
        });
    });

    it("keeps a tinted dark pane alone, its tint carrying the ink", () => {
        act(() => setThemePreference("dark"));
        const rendered = render(<GlassSurface tint="red" />).toJSON();
        expect(Array.isArray(rendered)).toBe(false);
    });
});
