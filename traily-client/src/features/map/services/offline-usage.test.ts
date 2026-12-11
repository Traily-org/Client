import AsyncStorage from "@react-native-async-storage/async-storage";

type OfflineUsageModule = typeof import("./offline-usage");

const KEY = "traily.preference.offlineMapUsage";

/**
 * The module as on launch, with `stored` kept on the device for the usage,
 * once the preferences have loaded.
 */
async function launchWith(stored?: string) {
    await AsyncStorage.clear();
    if (stored !== undefined) await AsyncStorage.setItem(KEY, stored);
    let usage!: OfflineUsageModule;
    let ready!: Promise<void>;
    jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        usage = require("./offline-usage");
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const preferences = require("@/lib/preferences");
        ready = new Promise<void>((resolve) => {
            const preference = preferences.createPreference(
                "probe",
                false,
                preferences.isBoolean,
            );
            preference.subscribe(resolve);
        });
    });
    await ready;
    return usage;
}

describe("offline map usage", () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it("starts with no trail map used", async () => {
        const usage = await launchWith();

        expect(usage.getTrailMapUsage()).toEqual({});
    });

    it("remembers when each trail's map was last used", async () => {
        const usage = await launchWith();

        usage.markTrailMapUsed("semnoz", 1_000);
        usage.markTrailMapUsed("parmelan", 2_000);
        usage.markTrailMapUsed("semnoz", 3_000);

        expect(usage.getTrailMapUsage()).toEqual({
            semnoz: 3_000,
            parmelan: 2_000,
        });
        expect(JSON.parse((await AsyncStorage.getItem(KEY))!)).toEqual({
            semnoz: 3_000,
            parmelan: 2_000,
        });
    });

    it("reads the usage kept on the device, without the unreadable dates", async () => {
        const usage = await launchWith(
            JSON.stringify({ semnoz: 1_000, parmelan: "yesterday" }),
        );

        expect(usage.getTrailMapUsage()).toEqual({ semnoz: 1_000 });
    });

    it.each([["null"], ['"semnoz"'], ["42"]])(
        "starts afresh from a kept usage that isn't one: %s",
        async (stored) => {
            const usage = await launchWith(stored);

            expect(usage.getTrailMapUsage()).toEqual({});
        },
    );

    it("marks a map used now by default", async () => {
        const usage = await launchWith();
        jest.spyOn(Date, "now").mockReturnValue(5_000);

        usage.markTrailMapUsed("semnoz");

        expect(usage.getTrailMapUsage()).toEqual({ semnoz: 5_000 });
    });
});
