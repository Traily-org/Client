import { HikeMapButton } from "./hike-map-button";

interface HikeRecenterButtonProps {
    visible: boolean;
    /** Height of the map's corner buttons, to sit above the right one. */
    cornerButtonSize: number;
    onPress: () => void;
}

/**
 * Round glass button above the bottom right corner, shown once the map was
 * moved by hand during a hike: brings the camera back onto the walker. A
 * long press says so.
 */
export function HikeRecenterButton({
    visible,
    cornerButtonSize,
    onPress,
}: HikeRecenterButtonProps) {
    return (
        <HikeMapButton
            visible={visible}
            cornerButtonSize={cornerButtonSize}
            level={0}
            label="Recentrer sur ma position"
            hint="Ramène la caméra sur toi et reprend le suivi."
            ios="location.north.line.fill"
            material="navigation"
            onPress={onPress}
        />
    );
}
