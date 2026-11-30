import { HikeMapButton } from "./hike-map-button";

interface HikeRailButtonProps {
    visible: boolean;
    /** Height of the map's corner buttons, to sit above the right one. */
    cornerButtonSize: number;
    onPress: () => void;
}

/**
 * Round glass button above the recenter one, shown once the camera was
 * dragged off the route's rail during a hike: puts it back on the rail,
 * where the route is closest, without going back to the walker. A long
 * press says so.
 */
export function HikeRailButton({
    visible,
    cornerButtonSize,
    onPress,
}: HikeRailButtonProps) {
    return (
        <HikeMapButton
            visible={visible}
            cornerButtonSize={cornerButtonSize}
            level={1}
            label="Revenir sur le sentier"
            hint="Raccroche la caméra au sentier, là où il est le plus proche."
            ios="point.topleft.down.to.point.bottomright.curvepath.fill"
            material="route"
            onPress={onPress}
        />
    );
}
