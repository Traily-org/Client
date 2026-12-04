import { StyleSheet, View } from "react-native";

import { withAlpha } from "@/constants/theme-colors";
import { useThemeColors } from "@/hooks/use-theme-colors";

/** Top corner radius of the trail sheets, from the search or the map. */
export const SHEET_TOP_RADIUS = 28;

/** Bar at the top center of a trail sheet, telling it can be pulled down. */
export function SheetGrabber() {
    const colors = useThemeColors();
    return (
        <View
            style={[
                styles.grabber,
                { backgroundColor: withAlpha(colors.foreground, 0.25) },
            ]}
        />
    );
}

const styles = StyleSheet.create({
    grabber: {
        marginTop: 8,
        width: 40,
        height: 5,
        borderRadius: 2.5,
    },
});
