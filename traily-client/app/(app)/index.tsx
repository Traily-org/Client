import { type ErrorBoundaryProps, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSharedValue } from "react-native-reanimated";

import { PhotoViewer } from "@/components/photo-viewer";
import { SyncBanner } from "@/components/sync-banner";

import {
    HikeActionBar,
    HikeCompassButton,
    HikeRailButton,
    HikeRecenterButton,
    HikeStatusCard,
    selectHikeTrail,
    TrailheadDirectionsSheet,
    useHikeMap,
    useHikeSession,
} from "@/features/hike-session";
import {
    MapControls,
    OfflineMapOffer,
    TrailyMap,
    useCornerButtonSize,
} from "@/features/map";
import {
    TrailPreview,
    TrailResults,
    useHomeMapTrails,
} from "@/features/trails";

// Catches a map style that failed to load (network error, missing key)
// instead of crashing the whole app. Retrying refetches the style.
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
    return (
        <View className="flex-1 items-center justify-center gap-4 bg-screen p-6">
            <Text className="text-center text-base text-foreground">
                Impossible de charger la carte. Vérifie ta connexion.
            </Text>
            <Pressable
                accessibilityRole="button"
                onPress={retry}
                className="rounded-xl bg-accent px-4 py-3"
            >
                <Text className="font-semibold text-on-accent">Réessayer</Text>
            </Pressable>
        </View>
    );
}

// Full-bleed map: the controls handle the safe areas themselves. The hike
// bar comes before MapControls so the search panel covers it. Choosing a
// trail from its sheet in the search sets the trail of the next hike and
// closes the search. The map draws the trails around what it shows, the
// picked one on top (TRA-137). Touching a trail (or a long press) frames
// it, focuses it and shows its preview, which opens its sheet; zooming in on
// a single trail focuses it too, without moving the map. The focused trail
// shows its points of interest, as on its sheet: touching one shows its
// photo. During a hike, zooming no longer focuses trails. Once a trail is
// picked for the hike (search or sheet), the map frames it and shows it
// alone, focused, without a preview, until the trail is removed or the hike
// ends, with a button that opens a navigation app to its trailhead
// (TRA-163). Once the hike starts, the map switches to the hike view (TRA-140):
// the camera follows the walker, turned to their heading, until the map is
// moved by hand (a button recenters it); the compass turns it north up or
// back to the way ahead (north up only, outside a running hike); on pause it
// shows the whole trail,
// and the trail walked once the hike ends. On the Mapbox view, dragging moves
// the camera on the trail's magnetic rail; dragged off it, the map is free
// until a second button puts it back on the rail. A trail picked whose map
// isn't on the device yet comes with the offer to download it for offline
// use.
export default function MapScreen() {
    const router = useRouter();
    const hike = useHikeSession();
    const mapTrails = useHomeMapTrails({
        zoomFocus: hike.status === "idle",
        selectedTrailId: hike.trail?.id,
    });
    const hikeMap = useHikeMap(mapTrails.selectedRoute);
    const cornerButtonSize = useCornerButtonSize();
    // The map's bearing, which turns the compass needle.
    const mapBearing = useSharedValue(0);
    const [directionsOpen, setDirectionsOpen] = useState(false);
    const start = mapTrails.selectedRoute?.[0];
    const trailhead =
        hike.trail && start ? { name: hike.trail.name, lngLat: start } : null;

    function openTrail(trailId: string) {
        router.push({ pathname: "/trail/[trailId]", params: { trailId } });
    }

    return (
        <View style={styles.container}>
            <TrailyMap
                bottomOffset={cornerButtonSize}
                trails={mapTrails.trails}
                highlightedTrailId={hike.trail?.id}
                focusedTrailId={mapTrails.focusedTrailId}
                framedTrail={mapTrails.framedTrail}
                pins={mapTrails.pins}
                onPressPin={mapTrails.viewPin}
                onViewportChange={mapTrails.updateViewport}
                onPressTrail={mapTrails.focusTrail}
                onPressMap={mapTrails.closeFocus}
                hike={hikeMap.hike}
                onStopFollowing={hikeMap.stopFollowing}
                onLeaveRail={hikeMap.leaveRail}
                bearing={mapBearing}
                northRequest={hikeMap.northRequest}
            />
            <HikeCompassButton
                orientation={hikeMap.compassOrientation}
                following={hikeMap.following}
                bearing={mapBearing}
                onPress={hikeMap.pressCompass}
            />
            <HikeActionBar
                cornerButtonSize={cornerButtonSize}
                onGoToTrailhead={
                    trailhead ? () => setDirectionsOpen(true) : undefined
                }
            />
            <HikeRecenterButton
                visible={hikeMap.canRecenter}
                cornerButtonSize={cornerButtonSize}
                onPress={hikeMap.recenter}
            />
            <HikeRailButton
                visible={hikeMap.canRejoinRail}
                cornerButtonSize={cornerButtonSize}
                onPress={hikeMap.rejoinRail}
            />
            <TrailPreview
                trailId={mapTrails.previewTrailId}
                order={mapTrails.previewOrder}
                cornerButtonSize={cornerButtonSize}
                onOpen={openTrail}
                onSwipe={mapTrails.showNeighbor}
                onClose={mapTrails.closeFocus}
            />
            <MapControls
                belowSearch={
                    <>
                        <SyncBanner />
                        {/* Moves as a whole when the banner shows: the card
                            animates its own moves, and would stay under the
                            banner when the animations are off. Not
                            collapsable: it must exist as a native view. */}
                        <View collapsable={false} style={styles.hikeStatus}>
                            <HikeStatusCard />
                        </View>
                    </>
                }
                renderSearchResults={({
                    query,
                    closeSearch,
                    focusCount,
                    coverProgress,
                }) => (
                    <TrailResults
                        query={query}
                        searchFocusCount={focusCount}
                        sheetOpenness={coverProgress}
                        selectedTrailId={hike.trail?.id}
                        selectionLocked={hike.status !== "idle"}
                        onSelectTrail={(trail) => {
                            selectHikeTrail(trail);
                            closeSearch();
                        }}
                    />
                )}
            />
            <PhotoViewer
                photo={mapTrails.viewedPhoto}
                onClose={mapTrails.closePhoto}
            />
            <OfflineMapOffer />
            {trailhead && (
                <TrailheadDirectionsSheet
                    visible={directionsOpen}
                    trailhead={trailhead}
                    onClose={() => setDirectionsOpen(false)}
                />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    // Down to the screen's edges: a tap beside the open card folds it.
    hikeStatus: {
        flex: 1,
        alignSelf: "stretch",
        alignItems: "flex-start",
        marginHorizontal: -16,
        paddingHorizontal: 16,
        pointerEvents: "box-none",
    },
});
