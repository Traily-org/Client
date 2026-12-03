// Contrast of the frosted glass over the map. Apart from
// glass-surface.test.tsx: map colors are raw colors, which ESLint only lets
// through in .test.ts files.
import { GLASS_OPACITY } from "./glass-surface";
import { blend, contrastRatio, themeColors } from "@/constants/theme-colors";

// What the map can show under the glass: white roads and snow, sand-colored
// relief, grey rock, dark forest on satellite, black.
const MAP_BACKGROUNDS = ["#ffffff", "#e8e4d8", "#808080", "#2a3324", "#000000"];

describe.each(["light", "dark"] as const)("frosted %s glass", (scheme) => {
    const colors = themeColors[scheme];
    const panes = MAP_BACKGROUNDS.map((map) =>
        blend(colors.surface, GLASS_OPACITY.fill, map),
    );

    it("keeps its text readable over any map (WCAG AA, 4.5:1)", () => {
        for (const pane of panes) {
            const muted = blend(
                colors.foreground,
                GLASS_OPACITY.inkMuted,
                pane,
            );
            expect(contrastRatio(colors.foreground, pane)).toBeGreaterThan(4.5);
            expect(contrastRatio(muted, pane)).toBeGreaterThan(4.5);
        }
    });

    // The hike status colors (time, offline map, off trail). The light ones
    // are under 4.5:1 even on white (TRA-136): this floor stops the glass
    // from making them worse.
    it("keeps the status colors at least at 3:1 over any map", () => {
        for (const pane of panes) {
            for (const role of ["success", "warning", "danger"] as const) {
                expect(contrastRatio(colors[role], pane)).toBeGreaterThan(3);
            }
        }
    });
});
