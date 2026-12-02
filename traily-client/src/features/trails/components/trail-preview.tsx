import { useEffect, useEffectEvent, useState } from "react";
import {
    type AccessibilityActionEvent,
    PanResponder,
    StyleSheet,
    useWindowDimensions,
    View,
    type ViewStyle,
} from "react-native";
import Animated, {
    Easing,
    FadeInDown,
    FadeOutDown,
    interpolate,
    useAnimatedStyle,
    useSharedValue,
    withTiming,
    type WithTimingConfig,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { ENTER_DURATION, TRANSITION } from "@/constants/motion";
import { withAlpha } from "@/constants/theme-colors";
import { useThemeColors } from "@/hooks/use-theme-colors";

import { useTrailDetails } from "../hooks/use-trail-details";
import { TrailCard } from "./trail-card";

const GAP = 12;
/**
 * Room between the previewed card and each screen edge: the neighbors
 * peek in it, past the gap between two cards.
 */
const INSET = 32;
const CARD_GAP = 10;
/** Movement before a drag counts as a swipe, so a tap still opens the sheet. */
const DRAG_START = 10;
/** Sideways drag, or flick speed, that moves on by one trail. */
const SWIPE_DISTANCE = 60;
/** Downward drag, or flick speed, that deselects the trail. */
const DISMISS_DISTANCE = 60;
const FLICK_VELOCITY = 0.4;
/** How far a drag goes with no trail on that side, or upwards. */
const RESISTANCE = 0.25;
/** Where a dismissed card ends up, faded out. */
const DISMISS_END = 140;
const SLIDE: WithTimingConfig = {
    duration: 280,
    easing: Easing.out(Easing.cubic),
};
const DISMISS: WithTimingConfig = {
    duration: 160,
    easing: Easing.in(Easing.quad),
};

type Step = 1 | -1;

interface TrailPreviewProps {
    /** Trail to preview; nothing shows without one. */
    trailId?: string;
    /**
     * Trails the preview swipes through, `trailId` included: its neighbors
     * in this order peek on each side.
     */
    order: string[];
    /** Height of the map's corner buttons, which the preview sits above. */
    cornerButtonSize: number;
    /** Touching the card, e.g. to open the trail sheet. */
    onOpen: (trailId: string) => void;
    /** Swipe left (1) or right (-1): show the next or previous trail. */
    onSwipe: (step: Step) => void;
    /** Swipe down: deselect the trail. */
    onClose: () => void;
}

/**
 * Card of the focused trail, floating above the map's corner buttons: the
 * same card as in the search results, the edges of the previous and next
 * trails peeking on each side. Swiping moves on by one trail, as does a
 * touch on a peeking card; swiping down deselects the trail.
 */
export function TrailPreview({
    trailId,
    order,
    cornerButtonSize,
    onOpen,
    onSwipe,
    onClose,
}: TrailPreviewProps) {
    const insets = useSafeAreaInsets();
    const index = trailId ? order.indexOf(trailId) : -1;

    return (
        <View
            style={[
                styles.container,
                { bottom: insets.bottom + cornerButtonSize + GAP },
            ]}
        >
            {index !== -1 && (
                // A new first trail (another touch on the map) comes in from
                // below; swipes keep it and slide the cards.
                <Carousel
                    key={order[0]}
                    order={order}
                    index={index}
                    onOpen={onOpen}
                    onSwipe={onSwipe}
                    onClose={onClose}
                />
            )}
        </View>
    );
}

interface CarouselProps {
    order: string[];
    /** Position of the previewed trail in `order`. */
    index: number;
    onOpen: (trailId: string) => void;
    onSwipe: (step: Step) => void;
    onClose: () => void;
}

/**
 * The cards laid on a strip at their place in the order, the previewed one
 * centered: a swipe slides the strip by one card.
 */
function Carousel({ order, index, onOpen, onSwipe, onClose }: CarouselProps) {
    const { width } = useWindowDimensions();
    const cardWidth = width - 2 * INSET;
    const step = cardWidth + CARD_GAP;
    const target = -index * step;

    // Strip position at rest, and the finger's drag on top of it.
    const offset = useSharedValue(target);
    const settledAt = useSharedValue(target);
    const dragX = useSharedValue(0);
    const dragY = useSharedValue(0);
    // Read by the pan handlers, which are made once.
    const layout = useSharedValue({ index, count: order.length, step });
    useEffect(() => {
        layout.set({ index, count: order.length, step });
        // Moved from elsewhere (e.g. a new screen width): slide there too.
        if (settledAt.get() !== target) {
            settledAt.set(target);
            offset.set(withTiming(target, SLIDE));
        }
    }, [layout, offset, settledAt, index, order.length, step, target]);

    // What a gesture asks for; a new object each time, so the same swipe
    // twice in a row still acts.
    const [request, setRequest] = useState<{ action: Step | "close" } | null>(
        null,
    );
    const act = useEffectEvent((action: Step | "close") => {
        if (action === "close") onClose();
        else onSwipe(action);
    });
    useEffect(() => {
        if (request) act(request.action);
    }, [request]);

    const [gestures] = useState(() => {
        // Axis the drag locked onto when it started, kept until it ends:
        // React Native may ask again mid-drag whether to take the touch.
        let axis: "x" | "y" = "x";
        let dragging = false;

        function settle() {
            dragging = false;
            dragX.set(withTiming(0, TRANSITION));
            dragY.set(withTiming(0, TRANSITION));
        }

        /** Slides the strip by one card and asks for that trail. */
        function go(direction: Step) {
            const current = layout.get();
            const next = current.index + direction;
            if (next < 0 || next >= current.count) {
                settle();
                return;
            }
            const end = -next * current.step;
            // The strip and the finger's drag land together, in one motion:
            // their sum slides from where the finger let go to the next card.
            settledAt.set(end);
            offset.set(withTiming(end, SLIDE));
            dragX.set(withTiming(0, SLIDE));
            dragY.set(withTiming(0, SLIDE));
            setRequest({ action: direction });
        }

        const pan = PanResponder.create({
            // Taken from the card's button once the finger clearly moves,
            // sideways or down: a tap still opens the sheet.
            onMoveShouldSetPanResponderCapture: (_, { dx, dy }) => {
                if (dragging) return false;
                if (Math.abs(dx) > DRAG_START && Math.abs(dx) > Math.abs(dy)) {
                    axis = "x";
                    return true;
                }
                if (dy > DRAG_START && dy > Math.abs(dx)) {
                    axis = "y";
                    return true;
                }
                return false;
            },
            onPanResponderGrant: () => {
                dragging = true;
            },
            onPanResponderTerminationRequest: () => false,
            onPanResponderMove: (_, { dx, dy }) => {
                if (axis === "y") {
                    dragY.set(dy > 0 ? dy : dy * RESISTANCE);
                    return;
                }
                const { index: at, count } = layout.get();
                const free = dx < 0 ? at < count - 1 : at > 0;
                dragX.set(free ? dx : dx * RESISTANCE);
            },
            // One trail per swipe, however far or fast.
            onPanResponderRelease: (_, { dx, dy, vx, vy }) => {
                dragging = false;
                if (axis === "y") {
                    if (dy > DISMISS_DISTANCE || vy > FLICK_VELOCITY) {
                        dragY.set(
                            withTiming(DISMISS_END, DISMISS, (finished) => {
                                // Not when a new touch caught the card.
                                if (finished) {
                                    scheduleOnRN(setRequest, {
                                        action: "close",
                                    });
                                }
                            }),
                        );
                    } else {
                        settle();
                    }
                    return;
                }
                if (
                    Math.abs(dx) > SWIPE_DISTANCE ||
                    Math.abs(vx) > FLICK_VELOCITY
                ) {
                    go(dx < 0 ? 1 : -1);
                } else {
                    settle();
                }
            },
            onPanResponderTerminate: settle,
        });
        return { pan, go };
    });

    const stripStyle = useAnimatedStyle(() => ({
        // Fades out as it is pulled down, gone when it leaves.
        opacity: interpolate(dragY.get(), [0, DISMISS_END], [1, 0], "clamp"),
        transform: [
            { translateX: offset.get() + dragX.get() },
            { translateY: Math.max(dragY.get(), -20) },
        ],
    }));

    // The swipes, for screen readers.
    const actions = [
        ...(index < order.length - 1
            ? [{ name: "next", label: "Sentier suivant" }]
            : []),
        ...(index > 0
            ? [{ name: "previous", label: "Sentier précédent" }]
            : []),
        { name: "close", label: "Fermer l'aperçu" },
    ];
    function handleAction(event: AccessibilityActionEvent) {
        const { actionName } = event.nativeEvent;
        if (actionName === "next") gestures.go(1);
        else if (actionName === "previous") gestures.go(-1);
        else if (actionName === "close") onClose();
    }

    // The previewed card and the two peeking around it.
    const shown = [index - 1, index, index + 1].filter(
        (position) => position >= 0 && position < order.length,
    );

    return (
        <Animated.View
            entering={FadeInDown.duration(ENTER_DURATION)}
            exiting={FadeOutDown.duration(ENTER_DURATION / 2)}
        >
            {/* Follows the finger; the wrapper slides in and out. */}
            <Animated.View {...gestures.pan.panHandlers} style={stripStyle}>
                {shown.map((position) => {
                    const previewed = position === index;
                    const left = INSET + position * step;
                    return (
                        <CarouselCard
                            key={order[position]}
                            trailId={order[position]}
                            // The previewed card gives the strip its height;
                            // its neighbors lie beside it.
                            style={
                                previewed
                                    ? { width: cardWidth, marginLeft: left }
                                    : {
                                          ...styles.neighbor,
                                          width: cardWidth,
                                          left,
                                      }
                            }
                            peeking={!previewed}
                            onPress={
                                previewed
                                    ? () => onOpen(order[position])
                                    : () =>
                                          gestures.go(position < index ? -1 : 1)
                            }
                            accessibilityActions={
                                previewed ? actions : undefined
                            }
                            onAccessibilityAction={
                                previewed ? handleAction : undefined
                            }
                        />
                    );
                })}
            </Animated.View>
        </Animated.View>
    );
}

interface CarouselCardProps {
    trailId: string;
    style: ViewStyle;
    /** A neighbor's edge: hidden from screen readers, which have actions. */
    peeking: boolean;
    onPress: () => void;
    accessibilityActions?: { name: string; label: string }[];
    onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
}

function CarouselCard({
    trailId,
    style,
    peeking,
    onPress,
    accessibilityActions,
    onAccessibilityAction,
}: CarouselCardProps) {
    const colors = useThemeColors();
    const trail = useTrailDetails(trailId);
    if (!trail) return null;
    return (
        <View
            style={[
                styles.card,
                {
                    boxShadow: `0px 6px 22px ${withAlpha(colors.shadow, 0.22)}`,
                },
                style,
            ]}
            importantForAccessibility={peeking ? "no-hide-descendants" : "auto"}
            accessibilityElementsHidden={peeking}
        >
            <TrailCard
                trail={trail}
                onPress={onPress}
                accessibilityActions={accessibilityActions}
                onAccessibilityAction={onAccessibilityAction}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    // Full width, the neighbors peeking at the edges, but lets touches
    // through to the map around the cards.
    container: {
        position: "absolute",
        left: 0,
        right: 0,
        pointerEvents: "box-none",
    },
    card: { borderRadius: 22 },
    neighbor: { position: "absolute", top: 0 },
});
