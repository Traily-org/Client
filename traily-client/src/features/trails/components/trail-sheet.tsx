import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";

import type { TrailDetails } from "../types";
import type { TrailSelectState } from "./select-trail-button";
import { SheetGrabber } from "./sheet-grabber";
import { TrailSheetContent } from "./trail-sheet-content";

interface TrailSheetProps {
    trailId: string;
    /** Shows the "Choisir" button; the sheet closes once it is pressed. */
    onSelect?: (trail: TrailDetails) => void;
    selectState?: TrailSelectState;
}

/**
 * Trail sheet as a screen of its own, for the links to a trail from outside
 * the search (home map, history, deep links). The search opens
 * `TrailSheetPanel` instead. Shown in a native sheet (formSheet) with the
 * same rounded corners (`SHEET_TOP_RADIUS`) and grabber as that panel; the
 * native sheet handles the drag.
 */
export function TrailSheet({
    trailId,
    onSelect,
    selectState,
}: TrailSheetProps) {
    const router = useRouter();

    function close() {
        if (router.canGoBack()) router.back();
        else router.replace("/");
    }

    return (
        <View style={styles.sheet}>
            <TrailSheetContent
                trailId={trailId}
                onClose={close}
                onSelect={
                    onSelect
                        ? (trail) => {
                              onSelect(trail);
                              close();
                          }
                        : undefined
                }
                selectState={selectState}
            />
            <View style={styles.grabber}>
                <SheetGrabber />
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    sheet: { flex: 1 },
    // Over the content, between the floating star and cross; the touch goes
    // through to the content and the native sheet.
    grabber: {
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        alignItems: "center",
        pointerEvents: "none",
    },
});
