import {
    PanResponder,
    type PanResponderCallbacks,
    type PanResponderGestureState,
} from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { getTrailDetails } from "../services/trails-service";
import { TrailPreview } from "./trail-preview";

const ORDER = ["parmelan", "semnoz", "mont-veyrier"];

function nameOf(trailId: string): string {
    const name = getTrailDetails(trailId)?.name;
    if (!name) throw new Error(`no mock trail ${trailId}`);
    return name;
}

function renderPreview(trailId: string) {
    const handlers = {
        onOpen: jest.fn(),
        onSwipe: jest.fn(),
        onClose: jest.fn(),
    };
    render(
        <TrailPreview
            trailId={trailId}
            order={ORDER}
            cornerButtonSize={64}
            {...handlers}
        />,
    );
    return handlers;
}

/** The previewed card: the only one screen readers see. */
function previewed() {
    return screen.getByRole("button");
}

function actionNames(): string[] {
    const actions: { name: string }[] =
        previewed().props.accessibilityActions ?? [];
    return actions.map((action) => action.name);
}

describe("TrailPreview", () => {
    it("opens the trail sheet on a tap, with no close button left", () => {
        const { onOpen } = renderPreview("semnoz");
        const label: string = previewed().props.accessibilityLabel;
        expect(label.startsWith(`${nameOf("semnoz")}, `)).toBe(true);
        fireEvent.press(previewed());
        expect(onOpen).toHaveBeenCalledWith("semnoz");
    });

    it("shows the edges of the trails before and after it", () => {
        renderPreview("semnoz");
        for (const trailId of ORDER) {
            expect(
                screen.getByText(nameOf(trailId), {
                    includeHiddenElements: true,
                }),
            ).toBeTruthy();
        }
    });

    it("moves on by one trail when a peeking card is touched", () => {
        const { onSwipe, onOpen } = renderPreview("semnoz");
        fireEvent.press(
            screen.getByText(nameOf("mont-veyrier"), {
                includeHiddenElements: true,
            }),
        );
        expect(onSwipe).toHaveBeenCalledWith(1);
        expect(onOpen).not.toHaveBeenCalled();
    });

    // Screen readers can't swipe the card: the same moves are actions.
    it("offers the swipes to screen readers", () => {
        const { onSwipe, onClose } = renderPreview("semnoz");
        expect(actionNames()).toEqual(["next", "previous", "close"]);

        fireEvent(previewed(), "accessibilityAction", {
            nativeEvent: { actionName: "previous" },
        });
        expect(onSwipe).toHaveBeenCalledWith(-1);
        fireEvent(previewed(), "accessibilityAction", {
            nativeEvent: { actionName: "close" },
        });
        expect(onClose).toHaveBeenCalled();
    });

    it("offers no move past either end", () => {
        renderPreview("parmelan");
        expect(actionNames()).toEqual(["next", "close"]);
    });

    it("shows nothing without a trail, or for one out of the order", () => {
        const handlers = {
            onOpen: jest.fn(),
            onSwipe: jest.fn(),
            onClose: jest.fn(),
        };
        const { rerender } = render(
            <TrailPreview order={ORDER} cornerButtonSize={64} {...handlers} />,
        );
        expect(screen.queryByRole("button")).toBeNull();

        rerender(
            <TrailPreview
                trailId="unknown"
                order={ORDER}
                cornerButtonSize={64}
                {...handlers}
            />,
        );
        expect(screen.queryByRole("button")).toBeNull();
    });

    describe("swipes", () => {
        // The card's pan handlers, as React Native would call them.
        let pan: PanResponderCallbacks;
        const event = {} as never;

        function gesture(
            moved: Partial<PanResponderGestureState>,
        ): PanResponderGestureState {
            return { dx: 0, dy: 0, vx: 0, vy: 0, ...moved } as never;
        }

        /** A drag of the card from a standstill, let go at `vx`, `vy`. */
        function drag(dx: number, dy: number, vx = 0, vy = 0) {
            const moved = gesture({ dx, dy, vx, vy });
            let taken = false;
            act(() => {
                taken =
                    pan.onMoveShouldSetPanResponderCapture?.(event, moved) ??
                    false;
                if (!taken) return;
                pan.onPanResponderGrant?.(event, moved);
                pan.onPanResponderMove?.(event, moved);
                pan.onPanResponderRelease?.(event, moved);
            });
            return taken;
        }

        beforeEach(() => {
            const create = PanResponder.create.bind(PanResponder);
            jest.spyOn(PanResponder, "create").mockImplementation((config) => {
                pan = config;
                return create(config);
            });
        });
        afterEach(() => {
            jest.useRealTimers();
            jest.restoreAllMocks();
        });

        it("moves on by one trail each way", () => {
            const { onSwipe } = renderPreview("semnoz");

            expect(drag(-120, 5)).toBe(true);
            expect(onSwipe).toHaveBeenLastCalledWith(1);

            // A short flick counts too.
            drag(20, 0, 0.8);
            expect(onSwipe).toHaveBeenLastCalledWith(-1);
            expect(onSwipe).toHaveBeenCalledTimes(2);
        });

        it("stays on the card for a short or a blocked drag", () => {
            const { onSwipe } = renderPreview("parmelan");

            drag(30, 0);
            // Nothing before the first trail.
            drag(120, 0);

            expect(onSwipe).not.toHaveBeenCalled();
        });

        it("deselects the trail once pulled down and faded out", () => {
            jest.useFakeTimers();
            const { onClose, onSwipe } = renderPreview("semnoz");

            expect(drag(5, 120)).toBe(true);
            expect(onClose).not.toHaveBeenCalled();
            act(() => jest.advanceTimersByTime(500));

            expect(onClose).toHaveBeenCalledTimes(1);
            expect(onSwipe).not.toHaveBeenCalled();
        });

        it("keeps the trail when pulled down a little, or flicked back up", () => {
            const { onClose } = renderPreview("semnoz");

            drag(0, 30);
            drag(0, 80, 0, -0.9);

            expect(onClose).not.toHaveBeenCalled();
        });

        it("leaves taps and upward drags to the card", () => {
            const { onClose, onSwipe } = renderPreview("semnoz");

            expect(drag(4, 4)).toBe(false);
            expect(drag(0, -80)).toBe(false);

            expect(onClose).not.toHaveBeenCalled();
            expect(onSwipe).not.toHaveBeenCalled();
        });

        it("doesn't take the touch again in the middle of a drag", () => {
            renderPreview("semnoz");
            const moved = gesture({ dx: -40 });

            act(() => {
                pan.onMoveShouldSetPanResponderCapture?.(event, moved);
                pan.onPanResponderGrant?.(event, moved);
            });

            expect(pan.onMoveShouldSetPanResponderCapture?.(event, moved)).toBe(
                false,
            );
            expect(pan.onPanResponderTerminationRequest?.(event, moved)).toBe(
                false,
            );
            act(() => pan.onPanResponderTerminate?.(event, moved));
            expect(pan.onMoveShouldSetPanResponderCapture?.(event, moved)).toBe(
                true,
            );
        });

        it("slides to the trail picked elsewhere", () => {
            const handlers = {
                onOpen: jest.fn(),
                onSwipe: jest.fn(),
                onClose: jest.fn(),
            };
            const { rerender } = render(
                <TrailPreview
                    trailId="semnoz"
                    order={ORDER}
                    cornerButtonSize={64}
                    {...handlers}
                />,
            );

            rerender(
                <TrailPreview
                    trailId="mont-veyrier"
                    order={ORDER}
                    cornerButtonSize={64}
                    {...handlers}
                />,
            );

            expect(previewed().props.accessibilityLabel).toContain(
                nameOf("mont-veyrier"),
            );
            expect(actionNames()).toEqual(["previous", "close"]);
        });
    });
});
