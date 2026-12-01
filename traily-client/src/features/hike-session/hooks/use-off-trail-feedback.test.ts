import { renderHook } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";

import { NO_TRACKING } from "../services/hike-tracking";
import {
    LONG_DETOUR_MS,
    REMINDER_INTERVAL_MS,
} from "../services/off-trail-reminder";
import type { HikeTracking } from "../types";
import { useOffTrailFeedback } from "./use-off-trail-feedback";

jest.mock("expo-haptics", () => ({
    notificationAsync: jest.fn(async () => undefined),
    NotificationFeedbackType: { Warning: "warning", Success: "success" },
}));

/** Off the trail since 0 when `offTrail`, at fix time `now`. */
function tracking(offTrail: boolean, now = 0): HikeTracking {
    return {
        ...NO_TRACKING,
        offTrail,
        offTrailSince: offTrail ? 0 : null,
        distanceToRouteM: offTrail ? 40 : 0,
        lastFix: { lngLat: [6, 45], accuracyM: 5, timestamp: now },
    };
}

function vibrations() {
    return jest
        .mocked(Haptics.notificationAsync)
        .mock.calls.map(([type]) => type);
}

describe("useOffTrailFeedback", () => {
    afterEach(() => jest.clearAllMocks());

    it("warns when the walker leaves the route, and cheers their return", () => {
        const hook = renderHook(
            ({ value }: { value: HikeTracking | null }) =>
                useOffTrailFeedback(value, false),
            { initialProps: { value: tracking(false) } },
        );
        hook.rerender({ value: tracking(true, 1000) });
        hook.rerender({ value: tracking(false, 2000) });
        expect(vibrations()).toEqual(["warning", "success"]);
    });

    it("stays still when a hike starts or ends", () => {
        const hook = renderHook(
            ({ value }: { value: HikeTracking | null }) =>
                useOffTrailFeedback(value, false),
            { initialProps: { value: null as HikeTracking | null } },
        );
        hook.rerender({ value: tracking(true, 1000) });
        hook.rerender({ value: null });
        expect(vibrations()).toEqual([]);
    });

    it("reminds now and then on a long detour, unless muted", () => {
        const hook = renderHook(
            ({ value, muted }: { value: HikeTracking; muted: boolean }) =>
                useOffTrailFeedback(value, muted),
            { initialProps: { value: tracking(true, 0), muted: false } },
        );
        hook.rerender({ value: tracking(true, LONG_DETOUR_MS), muted: false });
        hook.rerender({
            value: tracking(true, LONG_DETOUR_MS + 1000),
            muted: false,
        });
        expect(vibrations()).toEqual(["warning"]);

        hook.rerender({
            value: tracking(true, LONG_DETOUR_MS + REMINDER_INTERVAL_MS),
            muted: true,
        });
        expect(vibrations()).toEqual(["warning"]);
    });
});
