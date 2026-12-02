import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GlassButton } from "@/components/glass-button";
import { useGlassColors } from "@/components/glass-surface";
import { Icon } from "@/components/icon";
import { PhotoViewer, type ViewedPhoto } from "@/components/photo-viewer";
import { mapOverlayColors } from "@/constants/theme-colors";
import { TrailRouteMap } from "@/features/map";

import { useTrailDetails } from "../hooks/use-trail-details";
import { pinPhoto, toPhotoPins } from "../services/trail-pins";
import { DIFFICULTY } from "./trail-difficulty";

const CLOSE_SIZE = 44;
const MARGIN = 16;

interface TrailFullMapProps {
    trailId: string;
    onClose: () => void;
}

/**
 * Route of a trail on the whole screen, opened from the map of its sheet:
 * it pans and zooms freely within the route, and its photo pins open their
 * photo. A glass button closes it.
 */
export function TrailFullMap({ trailId, onClose }: TrailFullMapProps) {
    const insets = useSafeAreaInsets();
    const { ink } = useGlassColors();
    const trail = useTrailDetails(trailId);
    const [viewedPhoto, setViewedPhoto] = useState<ViewedPhoto | null>(null);

    // The framing keeps the route below the close button.
    const top = insets.top + MARGIN + CLOSE_SIZE;

    return (
        <View style={styles.screen}>
            {trail && (
                <TrailRouteMap
                    route={trail.route}
                    color={mapOverlayColors[DIFFICULTY[trail.difficulty].route]}
                    pins={toPhotoPins(trail.pointsOfInterest)}
                    onPressPin={(pinId) =>
                        setViewedPhoto(pinPhoto(trail.pointsOfInterest, pinId))
                    }
                    safeArea={{ top, bottom: insets.bottom }}
                />
            )}
            <View
                style={[
                    styles.close,
                    { top: insets.top + MARGIN, right: insets.right + MARGIN },
                ]}
            >
                <GlassButton
                    accessibilityLabel="Fermer la carte"
                    radius={CLOSE_SIZE / 2}
                    pressedScale={0.9}
                    onPress={onClose}
                    style={styles.closeButton}
                >
                    <Icon ios="xmark" material="close" size={18} color={ink} />
                </GlassButton>
            </View>
            <PhotoViewer
                photo={viewedPhoto}
                onClose={() => setViewedPhoto(null)}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1 },
    close: { position: "absolute" },
    closeButton: {
        width: CLOSE_SIZE,
        height: CLOSE_SIZE,
        alignItems: "center",
        justifyContent: "center",
    },
});
