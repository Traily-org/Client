import { act, renderHook } from "@testing-library/react-native";

import { MAP_MIN_ZOOM } from "@/constants/config";

import {
    DEFAULT_MAX_ZOOM,
    FOLLOW_ENTER_DURATION,
    FOLLOW_MAX_ZOOM,
    FOLLOW_MIN_ZOOM,
    FOLLOW_PITCH,
    type FollowStop,
} from "../components/hike-camera";
import type { MapHike } from "../types";
import {
    type HikeCameraControls,
    type HikeCameraRelief,
    useHikeCamera,
} from "./use-hike-camera";

type Options = Parameters<typeof useHikeCamera>[0];

// A straight route of about 4 km, heading north-east.
const ROUTE: [number, number][] = [
    [6.1, 45.8],
    [6.11, 45.81],
    [6.12, 45.82],
    [6.13, 45.83],
];

function makeHike(overrides: Partial<MapHike> = {}): MapHike {
    return {
        route: ROUTE,
        position: { lngLat: [6.105, 45.805], heading: 30 },
        walkedRoute: [ROUTE[0]],
        upcomingRoute: [[6.105, 45.805], ...ROUTE.slice(1)],
        offTrail: false,
        rejoin: null,
        track: [[ROUTE[0]]],
        paused: false,
        following: true,
        onRail: true,
        orientation: "heading",
        ...overrides,
    };
}

function setup(options: Partial<Options> = {}) {
    const controls: HikeCameraControls = {
        follow: jest.fn(),
        frame: jest.fn(),
    };
    const props: Options = {
        hike: makeHike(),
        bottomOffset: 60,
        controls,
        ...options,
    };
    const hook = renderHook((current: Options) => useHikeCamera(current), {
        initialProps: props,
    });
    const update = (next: Partial<Options>) => {
        Object.assign(props, next);
        hook.rerender({ ...props });
    };
    return { ...hook, controls, update };
}

function followCalls(controls: HikeCameraControls): FollowStop[] {
    return (controls.follow as jest.Mock).mock.calls.map(
        ([stop]: [FollowStop]) => stop,
    );
}

function lastFollow(controls: HikeCameraControls): FollowStop {
    const stop = followCalls(controls).at(-1);
    if (!stop) throw new Error("the camera never followed");
    return stop;
}

// Runs the rail's frames, and the promises they start.
async function runFrames(ms: number) {
    await act(async () => {
        jest.advanceTimersByTime(ms);
        await Promise.resolve();
    });
}

describe("useHikeCamera", () => {
    beforeEach(() => {
        jest.useFakeTimers();
        // The development log of the camera's choices.
        jest.spyOn(console, "log").mockImplementation(() => {});
    });
    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it("leaves the map alone without a hike", () => {
        const onStopFollowing = jest.fn();
        const { result, controls } = setup({
            hike: undefined,
            onStopFollowing,
        });

        result.current.handleMoveStart(true);

        expect(controls.follow).not.toHaveBeenCalled();
        expect(controls.frame).not.toHaveBeenCalled();
        expect(onStopFollowing).not.toHaveBeenCalled();
        expect(result.current.railEnabled).toBe(false);
        expect(result.current.zoomRange).toEqual({
            min: MAP_MIN_ZOOM,
            max: DEFAULT_MAX_ZOOM,
        });
        expect(result.current.rail.start()).toBe(false);
    });

    it("eases onto the walker, then glides with each new position", () => {
        const { controls, update } = setup();

        const enter = lastFollow(controls);
        expect(enter.center).toEqual([6.105, 45.805]);
        expect(enter.easing).toBe("ease");
        expect(enter.pitch).toBe(FOLLOW_PITCH);

        update({
            hike: makeHike({
                position: { lngLat: [6.106, 45.806], heading: 35 },
            }),
        });

        const step = lastFollow(controls);
        expect(step.center).toEqual([6.106, 45.806]);
        expect(step.easing).toBe("linear");
    });

    it("keeps the zoom in the follow range once the camera reached the walker", () => {
        const { result, update } = setup();
        expect(result.current.zoomRange.max).toBe(DEFAULT_MAX_ZOOM);

        act(() => jest.advanceTimersByTime(FOLLOW_ENTER_DURATION));
        expect(result.current.zoomRange).toEqual({
            min: FOLLOW_MIN_ZOOM,
            max: FOLLOW_MAX_ZOOM,
        });

        update({ hike: makeHike({ paused: true }) });
        expect(result.current.zoomRange.max).toBe(DEFAULT_MAX_ZOOM);
    });

    it("recenters at the zoom chosen by hand, not at a zoom by the map", () => {
        function zoomOnRecenter(byHand: boolean) {
            const { result, controls, update } = setup();
            update({ hike: makeHike({ following: false }) });
            act(() => result.current.handleMoveEnd(4, byHand));
            update({ hike: makeHike({ following: true }) });
            return lastFollow(controls).zoom;
        }

        expect(zoomOnRecenter(true)).toBe(FOLLOW_MIN_ZOOM);
        expect(zoomOnRecenter(false)).toBeGreaterThan(FOLLOW_MIN_ZOOM);
    });

    it("stops following on a gesture only", () => {
        const onStopFollowing = jest.fn();
        const { result } = setup({ onStopFollowing });

        result.current.handleMoveStart(false);
        expect(onStopFollowing).not.toHaveBeenCalled();

        result.current.handleMoveStart(true);
        expect(onStopFollowing).toHaveBeenCalledTimes(1);
    });

    it("turns north up at once, then back to the way ahead", () => {
        const { controls, update } = setup();
        const ahead = lastFollow(controls).bearing;
        expect(ahead).not.toBe(0);

        update({ hike: makeHike({ orientation: "north" }) });
        const north = lastFollow(controls);
        expect(north.bearing).toBe(0);
        expect(north.easing).toBe("ease");

        update({ hike: makeHike({ orientation: "heading" }) });
        expect(lastFollow(controls).easing).toBe("ease");
        expect(lastFollow(controls).bearing).toBeCloseTo(ahead);
    });

    it("doesn't turn the map for an orientation picked while not following", () => {
        const { controls, update } = setup({
            hike: makeHike({ following: false }),
        });

        update({ hike: makeHike({ following: false, orientation: "north" }) });

        expect(controls.follow).not.toHaveBeenCalled();
    });

    it("frames the whole route on pause, and the route walked once over", () => {
        const { controls, update } = setup();

        update({ hike: makeHike({ paused: true }) });
        expect(controls.frame).toHaveBeenCalledTimes(1);
        expect((controls.frame as jest.Mock).mock.calls[0][0]).toBe(ROUTE);

        update({ hike: undefined });
        expect(controls.frame).toHaveBeenCalledTimes(2);

        // Nothing left to frame afterwards.
        update({ hike: undefined, bottomOffset: 80 });
        expect(controls.frame).toHaveBeenCalledTimes(2);
    });

    describe("with a 3D terrain", () => {
        function terrain(
            elevationAt: HikeCameraRelief["elevationAt"],
        ): HikeCameraRelief {
            return { elevationAt: jest.fn(elevationAt), exaggeration: 1.5 };
        }

        async function walk(
            update: (next: Partial<Options>) => void,
            steps: number,
            from = 0,
        ) {
            for (let i = from + 1; i <= from + steps; i++) {
                const lngLat: [number, number] = [
                    6.105 + i * 0.0005,
                    45.805 + i * 0.0005,
                ];
                await act(async () => {
                    update({
                        hike: makeHike({ position: { lngLat, heading: 45 } }),
                    });
                    await Promise.resolve();
                });
            }
        }

        it("looks further down when the relief ahead hides the way", async () => {
            // A wall ahead of the walker, flat ground under them.
            const relief = terrain(async ([lng]) => (lng > 6.1055 ? 900 : 0));
            const { controls, update } = setup({ relief });
            await act(async () => {
                await Promise.resolve();
            });

            await walk(update, 2);

            expect(relief.elevationAt).toHaveBeenCalled();
            expect(lastFollow(controls).pitch).toBeLessThan(FOLLOW_PITCH);
        });

        it("waits a few positions while the terrain has no height yet", async () => {
            const relief = terrain(async () => null);
            const { update } = setup({ relief });
            await act(async () => {
                await Promise.resolve();
            });
            expect(relief.elevationAt).toHaveBeenCalledTimes(1);

            await walk(update, 4);
            expect(relief.elevationAt).toHaveBeenCalledTimes(1);

            await walk(update, 1);
            expect(relief.elevationAt).toHaveBeenCalledTimes(2);
        });

        it("tilts back under a lower max, e.g. while saving battery", async () => {
            const relief = terrain(async () => 0);
            const { controls, update } = setup({ relief });
            await act(async () => {
                await Promise.resolve();
            });
            await walk(update, 1);
            expect(lastFollow(controls).pitch).toBe(FOLLOW_PITCH);

            update({ maxPitch: 30 });
            await walk(update, 1, 1);

            // The tilt eases down towards the new max.
            expect(lastFollow(controls).pitch).toBeLessThan(FOLLOW_PITCH);
        });
    });

    describe("rail", () => {
        it("takes a drag only while the hike runs on the rail", () => {
            const paused = setup({ hike: makeHike({ paused: true }) });
            expect(paused.result.current.rail.start()).toBe(false);
            expect(paused.result.current.railEnabled).toBe(false);

            const free = setup({ hike: makeHike({ onRail: false }) });
            expect(free.result.current.rail.start()).toBe(false);
            expect(free.result.current.railEnabled).toBe(false);
        });

        it("slides the camera along the route, then glides to rest", async () => {
            const onStopFollowing = jest.fn();
            const { result, controls } = setup({ onStopFollowing });
            const focus = jest.fn();
            result.current.railFocus.subscribe(focus);
            (controls.follow as jest.Mock).mockClear();

            act(() => {
                expect(result.current.rail.start()).toBe(true);
            });
            expect(onStopFollowing).toHaveBeenCalledTimes(1);

            act(() => result.current.rail.move(0, 200));
            await runFrames(300);

            const moves = followCalls(controls);
            expect(moves.length).toBeGreaterThan(0);
            const sliding = moves.at(-1)!;
            expect(sliding.easing).toBe("linear");
            expect(sliding.zoom).toBeUndefined();
            expect(focus).toHaveBeenCalled();
            expect(result.current.railFocus.get()).not.toBeNull();
            // Forward along the route: north-east of the walker.
            expect(sliding.center[0]).toBeGreaterThan(6.105);
            expect(sliding.center[1]).toBeGreaterThan(45.805);

            act(() => result.current.rail.end(1));
            await runFrames(5000);
            const rested = followCalls(controls).length;
            const glided = lastFollow(controls).center;
            expect(glided[1]).toBeGreaterThan(sliding.center[1]);

            // At rest: no more moves.
            await runFrames(1000);
            expect(followCalls(controls)).toHaveLength(rested);
        });

        it("springs back onto the route when let go near it", async () => {
            const { result, controls } = setup({
                hike: makeHike({ following: false, orientation: "north" }),
            });

            act(() => {
                result.current.rail.start();
            });
            // A little to the side, within the magnet.
            act(() => result.current.rail.move(-20, 0));
            await runFrames(200);
            const aside = lastFollow(controls);
            expect(aside.bearing).toBe(0);

            act(() => result.current.rail.end(0));
            await runFrames(3000);
            const back = lastFollow(controls);
            expect(Math.abs(back.center[0] - 6.105)).toBeLessThan(
                Math.abs(aside.center[0] - 6.105),
            );
        });

        it("lets the camera go free past the magnet, until put back on the rail", async () => {
            const onLeaveRail = jest.fn();
            const { result, controls, update } = setup({
                hike: makeHike({ following: false }),
                onLeaveRail,
            });

            act(() => {
                result.current.rail.start();
            });
            act(() => result.current.rail.move(-600, 0));
            await runFrames(100);
            // Free, still under the finger.
            act(() => result.current.rail.move(-50, 50));
            expect(result.current.rail.start()).toBe(false);
            await runFrames(100);
            expect(onLeaveRail).not.toHaveBeenCalled();

            act(() => result.current.rail.end(2));
            expect(onLeaveRail).toHaveBeenCalledTimes(1);
            await runFrames(3000);
            const landed = followCalls(controls).length;
            await runFrames(1000);
            expect(followCalls(controls)).toHaveLength(landed);

            // The map took the drags back.
            update({ hike: makeHike({ following: false, onRail: false }) });
            expect(result.current.railEnabled).toBe(false);

            // Back on the rail: from where the camera is, to the route.
            const away: [number, number] = [6.2, 45.8];
            act(() =>
                result.current.handleCamera({
                    center: away,
                    zoom: 16,
                    heading: 10,
                    pitch: 40,
                }),
            );
            await act(async () => {
                update({ hike: makeHike({ following: false, onRail: true }) });
                await Promise.resolve();
            });
            await runFrames(16);
            const joining = lastFollow(controls).center;
            expect(joining[0]).toBeGreaterThan(6.13);

            await runFrames(3000);
            expect(lastFollow(controls).center[0]).toBeLessThan(joining[0]);
        });

        it("puts the camera back where the map's focus is, when it knows it", async () => {
            const focusCoordinate = jest.fn(
                async (): Promise<[number, number]> => [6.11, 45.81],
            );
            const { result, controls, update } = setup({
                hike: makeHike({ following: false, onRail: false }),
                focusCoordinate,
            });
            act(() =>
                result.current.handleCamera({
                    center: [6.3, 45.9],
                    zoom: 16,
                    heading: 0,
                    pitch: 50,
                }),
            );

            await act(async () => {
                update({ hike: makeHike({ following: false, onRail: true }) });
                await Promise.resolve();
            });
            await runFrames(16);

            expect(focusCoordinate).toHaveBeenCalled();
            const [lng] = lastFollow(controls).center;
            expect(lng).toBeLessThan(6.2);
        });

        it("doesn't rejoin the rail without a camera, or while following", async () => {
            const focusCoordinate = jest.fn(async () => null);
            const { controls, update } = setup({
                hike: makeHike({ following: false, onRail: false }),
                focusCoordinate,
            });

            await act(async () => {
                update({ hike: makeHike({ following: false, onRail: true }) });
                await Promise.resolve();
            });

            expect(focusCoordinate).not.toHaveBeenCalled();
            expect(controls.follow).not.toHaveBeenCalled();
        });

        it("drops the rail when recentered on the walker", async () => {
            const { result, controls, update } = setup({
                hike: makeHike({ following: false }),
            });
            act(() => {
                result.current.rail.start();
            });
            act(() => result.current.rail.move(0, 300));
            await runFrames(100);
            const set = jest.fn();
            result.current.railFocus.subscribe(set);

            update({ hike: makeHike({ following: true }) });

            expect(result.current.railFocus.get()).toBeNull();
            expect(set).toHaveBeenCalled();
            (controls.follow as jest.Mock).mockClear();
            await runFrames(500);
            // Only the walker's steps move the camera now.
            expect(
                followCalls(controls).every((stop) => stop.zoom !== undefined),
            ).toBe(true);
        });

        it("ignores moves without a drag on the rail", () => {
            const { result, controls } = setup({
                hike: makeHike({ following: false }),
            });

            act(() => result.current.rail.move(10, 10));
            act(() => jest.advanceTimersByTime(500));

            expect(controls.follow).not.toHaveBeenCalled();
        });

        it("stops its frames once unmounted", async () => {
            const { result, controls, unmount } = setup({
                hike: makeHike({ following: false }),
            });
            act(() => {
                result.current.rail.start();
            });
            act(() => result.current.rail.move(0, 300));
            unmount();
            (controls.follow as jest.Mock).mockClear();

            await runFrames(500);

            expect(controls.follow).not.toHaveBeenCalled();
        });
    });
});
