import * as Location from "expo-location";

import type { LocationFix } from "../types";
import { SAMPLING } from "./gps-sampling";
import { phoneLocation, toLocationFix } from "./location-source";

const mocked = jest.mocked(Location);

const COORDS: Location.LocationObjectCoords = {
    latitude: 45.8,
    longitude: 6.1,
    altitude: 1240,
    accuracy: 6,
    altitudeAccuracy: 4,
    heading: 90,
    speed: 1.2,
};

function permission(changes: object) {
    return {
        granted: true,
        canAskAgain: true,
        expires: "never",
        status: "granted",
        ...changes,
    } as Location.LocationPermissionResponse;
}

describe("phone location access", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mocked.hasServicesEnabledAsync.mockResolvedValue(true);
    });

    it("only asks the user when told to", async () => {
        mocked.getForegroundPermissionsAsync.mockResolvedValue(permission({}));
        mocked.requestForegroundPermissionsAsync.mockResolvedValue(
            permission({}),
        );
        await phoneLocation.getAccess(false);
        expect(mocked.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
        await phoneLocation.getAccess(true);
        expect(mocked.requestForegroundPermissionsAsync).toHaveBeenCalled();
    });

    it.each([
        ["granted", { android: { accuracy: "fine" } }],
        ["granted", { ios: { scope: "whenInUse", accuracy: "full" } }],
        ["approximate", { android: { accuracy: "coarse" } }],
        ["approximate", { ios: { scope: "whenInUse", accuracy: "reduced" } }],
        ["denied", { granted: false }],
        ["blocked", { granted: false, canAskAgain: false }],
    ])("tells %s from %j", async (access, changes) => {
        mocked.getForegroundPermissionsAsync.mockResolvedValue(
            permission(changes),
        );
        expect(await phoneLocation.getAccess(false)).toBe(access);
    });

    it("tells when the phone's location is turned off", async () => {
        mocked.getForegroundPermissionsAsync.mockResolvedValue(permission({}));
        mocked.hasServicesEnabledAsync.mockResolvedValue(false);
        expect(await phoneLocation.getAccess(false)).toBe("disabled");
    });
});

describe("phone location watch", () => {
    it("gives each position as a fix, then stops", async () => {
        const remove = jest.fn();
        mocked.watchPositionAsync.mockResolvedValue({ remove });
        const fixes: LocationFix[] = [];
        const onError = jest.fn();
        const watch = await phoneLocation.watch(
            (fix) => {
                fixes.push(fix);
            },
            onError,
            SAMPLING.normal.walking,
        );

        const [, onLocation, onLocationError] =
            mocked.watchPositionAsync.mock.calls[0];
        onLocation({ coords: COORDS, timestamp: 1000 });
        expect(fixes).toEqual([
            {
                lngLat: [6.1, 45.8],
                accuracyM: 6,
                timestamp: 1000,
                altitudeM: 1240,
                speedMps: 1.2,
            },
        ]);
        onLocationError?.("lost");
        expect(onError).toHaveBeenCalled();
        expect(watch.background).toBe(false);
        void watch.stop();
        expect(remove).toHaveBeenCalled();
    });
});

describe("toLocationFix", () => {
    const fix = (coords: Partial<Location.LocationObjectCoords>) =>
        toLocationFix({ coords: { ...COORDS, ...coords }, timestamp: 0 });

    it("leaves out the measures the phone marks as invalid", () => {
        expect(fix({ speed: -1 }).speedMps).toBeNull();
        expect(fix({ speed: null }).speedMps).toBeNull();
        expect(fix({ altitudeAccuracy: -1 }).altitudeM).toBeNull();
        expect(fix({ altitude: null }).altitudeM).toBeNull();
        // Android's way of having no altitude.
        expect(fix({ altitude: 0, altitudeAccuracy: 0 }).altitudeM).toBeNull();
    });

    it("keeps an altitude at sea level, or without its precision", () => {
        expect(fix({ altitude: 0, altitudeAccuracy: 3 }).altitudeM).toBe(0);
        expect(fix({ altitudeAccuracy: null }).altitudeM).toBe(1240);
    });

    it("never trusts a position of unknown precision", () => {
        expect(fix({ accuracy: null }).accuracyM).toBe(Infinity);
    });
});
