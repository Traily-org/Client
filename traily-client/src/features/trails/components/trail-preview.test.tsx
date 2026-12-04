import { fireEvent, render, screen } from "@testing-library/react-native";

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
});
