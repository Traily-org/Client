// Native modules that jest-expo's preset doesn't mock, set up as their
// packages document it. Loaded before every test file.

jest.mock(
    "react-native-safe-area-context",
    () =>
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        require("react-native-safe-area-context/jest/mock").default,
);

jest.mock("react-native-worklets", () =>
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("react-native-worklets/src/mock"),
);

// eslint-disable-next-line @typescript-eslint/no-require-imports
require("react-native-reanimated").setUpTests();

jest.mock("@react-native-async-storage/async-storage", () =>
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

// A fake Mapbox token, read when the map modules load: the native maps
// throw without one (a test removes it to check that).
process.env.EXPO_PUBLIC_MAPBOX_TOKEN ??= "pk.test";

// The phone's own power saver, off: jest-expo's automatic mock can't
// subscribe to it.
jest.mock("expo-battery", () => ({ useLowPowerMode: () => false }));

// No SQLite in the tests: the app falls back to memory. The SQL itself is
// tested on node:sqlite (src/lib/db/testing).
jest.mock("expo-sqlite", () => ({
    openDatabaseAsync: () => Promise.reject(new Error("no SQLite in tests")),
}));

// No GPS in the tests: the permission is refused unless a test grants it.
jest.mock("expo-location", () => {
    const refused = { granted: false, canAskAgain: true, status: "denied" };
    return {
        Accuracy: { Highest: 5 },
        ActivityType: { Fitness: 3 },
        getForegroundPermissionsAsync: jest.fn(async () => refused),
        requestForegroundPermissionsAsync: jest.fn(async () => refused),
        hasServicesEnabledAsync: jest.fn(async () => true),
        watchPositionAsync: jest.fn(async () => ({ remove: jest.fn() })),
        startLocationUpdatesAsync: jest.fn(async () => {}),
        stopLocationUpdatesAsync: jest.fn(async () => {}),
        hasStartedLocationUpdatesAsync: jest.fn(async () => true),
    };
});

// Tasks never run by themselves: a test calls the one it checks.
jest.mock("expo-task-manager", () => ({ defineTask: jest.fn() }));
