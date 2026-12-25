import type { LngLat, LocationFix } from "../types";
import type { Sampling } from "./gps-sampling";
import { createHikeLocation, SIGNAL_LOST_MS } from "./hike-location";
import { SAMPLING } from "./gps-sampling";
import type { LocationAccess, LocationWatch } from "./location-source";

const ROUTE: LngLat[] = [
    [6.1, 45.8],
    [6.1, 45.81],
];

function fix(changes: Partial<LocationFix> = {}): LocationFix {
    return {
        lngLat: ROUTE[0],
        accuracyM: 5,
        timestamp: Date.now(),
        ...changes,
    };
}

/** A phone whose access and positions the test decides. */
function createPhone(access: LocationAccess = "granted", background = true) {
    const watches: {
        onFix: (fix: LocationFix) => void;
        onError: () => void;
        stop: jest.Mock;
        adapt: jest.Mock;
    }[] = [];
    return {
        access,
        watches,
        getAccess: jest.fn(async function (this: { access: LocationAccess }) {
            return this.access;
        }),
        watch: jest.fn(
            async (
                onFix: (fix: LocationFix) => void,
                onError: () => void,
                _sampling: Sampling,
            ) => {
                const stop = jest.fn();
                const adapt = jest.fn();
                watches.push({ onFix, onError, stop, adapt });
                return { stop, background, adapt };
            },
        ),
    };
}

const settle = () => jest.advanceTimersByTimeAsync(0);

describe("hike location", () => {
    beforeEach(() => jest.useFakeTimers({ now: 1_000_000 }));
    afterEach(() => jest.useRealTimers());

    async function start(access?: LocationAccess) {
        const phone = createPhone(access);
        const record = jest.fn();
        const location = createHikeLocation(phone, record);
        location.start(ROUTE);
        await settle();
        return { phone, record, location };
    }

    it("asks for access, then records the fixes along the route", async () => {
        const { phone, record, location } = await start();
        expect(phone.getAccess).toHaveBeenCalledWith(true);
        expect(location.getStatus()).toBe("searching");

        const first = fix();
        phone.watches[0].onFix(first);
        expect(record).toHaveBeenCalledWith(first, ROUTE);
        expect(location.getStatus()).toBe("tracking");
    });

    /** A minute of fixes without moving. */
    async function rest(phone: ReturnType<typeof createPhone>) {
        for (let second = 0; second < 60; second++) {
            await jest.advanceTimersByTimeAsync(1000);
            phone.watches[0].onFix(fix({ speedMps: 0 }));
        }
    }

    it("asks for fewer fixes once the walker rests", async () => {
        const { phone } = await start();
        expect(phone.watch.mock.calls[0]).toContain(SAMPLING.normal.walking);
        const { adapt } = phone.watches[0];
        phone.watches[0].onFix(fix({ speedMps: 1.3 }));
        expect(adapt).toHaveBeenLastCalledWith(SAMPLING.normal.walking);
        await rest(phone);
        expect(adapt).toHaveBeenLastCalledWith(SAMPLING.normal.still);
    });

    it("applies the battery saver at once to the hike in progress", async () => {
        const { phone, location } = await start();
        location.setBatterySaver(true);
        expect(phone.watches[0].adapt).toHaveBeenLastCalledWith(
            SAMPLING.saver.walking,
        );
        location.stop();
        location.start(ROUTE);
        await settle();
        expect(phone.watch.mock.calls[1]).toContain(SAMPLING.saver.walking);
    });

    it("matches the fixes against the latest route", async () => {
        const { phone, record, location } = await start();
        const route = [...ROUTE];
        location.setRoute(route);
        phone.watches[0].onFix(fix());
        expect(record.mock.calls[0][1]).toBe(route);
    });

    it("stops the GPS, and ignores what still comes from it", async () => {
        const { phone, record, location } = await start();
        location.stop();
        expect(phone.watches[0].stop).toHaveBeenCalled();
        phone.watches[0].onFix(fix());
        phone.watches[0].onError();
        expect(record).not.toHaveBeenCalled();
        expect(location.getStatus()).toBe("off");
        await jest.advanceTimersByTimeAsync(SIGNAL_LOST_MS);
        expect(location.getStatus()).toBe("off");
    });

    it("leaves no GPS running when stopped while it starts", async () => {
        const phone = createPhone();
        const location = createHikeLocation(phone, jest.fn());
        location.start(ROUTE);
        location.stop();
        await settle();
        expect(phone.watch).not.toHaveBeenCalled();

        let ready = (_watch: LocationWatch) => {};
        phone.watch.mockImplementationOnce(
            () => new Promise((resolve) => (ready = resolve as typeof ready)),
        );
        location.start(ROUTE);
        await settle();
        location.stop();
        const stop = jest.fn();
        ready({ stop, background: true });
        await settle();
        expect(stop).toHaveBeenCalled();
    });

    it.each<LocationAccess>(["denied", "blocked", "approximate", "disabled"])(
        "doesn't start the GPS when access is %s",
        async (access) => {
            const { phone, location } = await start(access);
            expect(location.getStatus()).toBe(access);
            expect(phone.watch).not.toHaveBeenCalled();
        },
    );

    it("checks again without asking, only after a problem", async () => {
        const { phone, location } = await start("blocked");
        phone.access = "granted";
        location.recheck();
        await settle();
        expect(phone.getAccess).toHaveBeenLastCalledWith(false);
        expect(location.getStatus()).toBe("searching");

        location.recheck();
        await settle();
        expect(phone.watch).toHaveBeenCalledTimes(1);
    });

    it("asks again when the user retries", async () => {
        const { phone, location } = await start("denied");
        phone.access = "granted";
        location.retry();
        await settle();
        expect(phone.getAccess).toHaveBeenLastCalledWith(true);
        expect(location.getStatus()).toBe("searching");

        location.stop();
        location.retry();
        await settle();
        expect(location.getStatus()).toBe("off");
    });

    it("tells when the GPS fails", async () => {
        const { phone, location } = await start();
        phone.watches[0].onError();
        expect(location.getStatus()).toBe("failed");
        expect(phone.watches[0].stop).toHaveBeenCalled();

        phone.watch.mockRejectedValueOnce(new Error("no GPS"));
        location.retry();
        await settle();
        expect(location.getStatus()).toBe("failed");
    });

    it("searches again after a while without a precise fix", async () => {
        const { phone, location } = await start();
        phone.watches[0].onFix(fix());
        await jest.advanceTimersByTimeAsync(SIGNAL_LOST_MS - 1000);
        phone.watches[0].onFix(fix({ accuracyM: 200 }));
        expect(location.getStatus()).toBe("tracking");
        await jest.advanceTimersByTimeAsync(1000);
        expect(location.getStatus()).toBe("searching");

        phone.watches[0].onFix(fix());
        expect(location.getStatus()).toBe("tracking");
    });

    it("tells why the signal is lost when the access is gone", async () => {
        const { phone, location } = await start();
        phone.watches[0].onFix(fix());
        phone.access = "disabled";
        await jest.advanceTimersByTimeAsync(SIGNAL_LOST_MS);
        expect(location.getStatus()).toBe("disabled");
        expect(phone.watches[0].stop).toHaveBeenCalled();
    });

    it("skips an old position given first, whatever the phone's clock", async () => {
        const { phone, record } = await start();
        const old = fix({ timestamp: Date.now() - 60_000 });
        phone.watches[0].onFix(old);
        expect(record).not.toHaveBeenCalled();
        // Every fix looks old when the clock is ahead: only one is lost.
        phone.watches[0].onFix(old);
        expect(record).toHaveBeenCalledTimes(1);
    });

    it("tells when the recording stops with the app off screen", async () => {
        const location = createHikeLocation(
            createPhone("granted", false),
            jest.fn(),
        );
        const listener = jest.fn();
        location.subscribe(listener);
        expect(location.recordsInBackground()).toBe(true);
        location.start(ROUTE);
        await settle();
        expect(location.recordsInBackground()).toBe(false);
        expect(listener).toHaveBeenCalled();

        location.stop();
        expect(location.recordsInBackground()).toBe(true);
    });

    it("tells its listeners until they leave", async () => {
        const { phone, location } = await start();
        const listener = jest.fn();
        const unsubscribe = location.subscribe(listener);
        phone.watches[0].onFix(fix());
        phone.watches[0].onFix(fix());
        expect(listener).toHaveBeenCalledTimes(1);
        unsubscribe();
        location.stop();
        expect(listener).toHaveBeenCalledTimes(1);
    });
});
