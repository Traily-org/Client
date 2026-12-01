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
