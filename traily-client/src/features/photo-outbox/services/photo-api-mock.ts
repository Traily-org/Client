import type { Identification, PhotoApi } from "./photo-api";

// shortcut: fake answer when EXPO_PUBLIC_API_MOCK=true, for working without the backend.
export function createMockPhotoApi(delayMs = 300): PhotoApi {
    return {
        async send(): Promise<Identification> {
            await new Promise((resolve) => setTimeout(resolve, delayMs));
            return {
                species: "Bellis perennis",
                common_name: "Pâquerette",
                confidence: 0.91,
                abstained: false,
                abstain_reason: null,
                alternatives: [],
            };
        },
    };
}
