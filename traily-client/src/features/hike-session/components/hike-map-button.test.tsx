import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { HikeMapButton } from "./hike-map-button";

const LABEL = "Recentrer sur ma position";
const HINT = "Ramène la caméra sur toi et reprend le suivi.";

function renderButton(visible = true) {
    const onPress = jest.fn();
    const view = render(
        <HikeMapButton
            visible={visible}
            cornerButtonSize={64}
            level={1}
            label={LABEL}
            hint={HINT}
            ios="location.north.line.fill"
            material="navigation"
            onPress={onPress}
        />,
    );
    return { ...view, onPress };
}

function button() {
    return screen.getByRole("button", { name: LABEL });
}

describe("HikeMapButton", () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    it("stays hidden until asked for", () => {
        renderButton(false);

        expect(screen.toJSON()).toBeNull();
    });

    it("says what it does to screen readers, and acts on a press", () => {
        const { onPress } = renderButton();

        expect(button().props.accessibilityHint).toBe(HINT);
        fireEvent.press(button());

        expect(onPress).toHaveBeenCalledTimes(1);
        expect(screen.queryByText(HINT)).toBeNull();
    });

    it("shows its tip for a while after a long press", () => {
        const { onPress } = renderButton();

        fireEvent(button(), "longPress");
        expect(
            screen.getByText(LABEL, { includeHiddenElements: true }),
        ).toBeTruthy();
        expect(
            screen.getByText(HINT, { includeHiddenElements: true }),
        ).toBeTruthy();
        expect(onPress).not.toHaveBeenCalled();

        act(() => jest.advanceTimersByTime(2500));
        expect(
            screen.queryByText(HINT, { includeHiddenElements: true }),
        ).toBeNull();
    });

    it("shows the tip for its full time again on a new long press", () => {
        renderButton();

        fireEvent(button(), "longPress");
        act(() => jest.advanceTimersByTime(2000));
        fireEvent(button(), "longPress");
        act(() => jest.advanceTimersByTime(2000));

        expect(
            screen.getByText(HINT, { includeHiddenElements: true }),
        ).toBeTruthy();
        act(() => jest.advanceTimersByTime(500));
        expect(
            screen.queryByText(HINT, { includeHiddenElements: true }),
        ).toBeNull();
    });
});
