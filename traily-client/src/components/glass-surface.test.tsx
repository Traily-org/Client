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

            // Jest renders the iOS 26 Liquid Glass.
            const glass = render(<GlassSurface />).toJSON();
            expect(glass).toHaveProperty("props.colorScheme", scheme);

            const { result } = renderHook(() => useGlassColors());
            expect(result.current.ink).toBe(colors.foreground);
            expect(result.current.inkMuted).toBe(
                withAlpha(colors.foreground, GLASS_OPACITY.inkMuted),
            );
        },
    );
});
