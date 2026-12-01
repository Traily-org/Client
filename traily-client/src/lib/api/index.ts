import { API_TIMEOUT_MS, API_URL } from "@/constants/config";
import { secureTokenStore, secureUserCache } from "@/lib/secure-storage";
import { setAnonymous } from "@/store/session";

import { createApiClient } from "./client";
import { createSessionTokenStore } from "./session-tokens";

/** Tokens of the session, shared by the API client and the auth feature. */
export const sessionTokens = createSessionTokenStore(secureTokenStore);

export const apiClient = createApiClient({
    baseUrl: API_URL,
    timeoutMs: API_TIMEOUT_MS,
    tokens: sessionTokens,
    // Same clean-up as a sign out: no tokens, and no user kept on the phone.
    // The user is signed out even if forgetting the kept user fails.
    onSessionExpired: async () => {
        setAnonymous();
        await secureUserCache.clear().catch(() => {});
    },
});

export { ApiError } from "./client";
export type { ApiClient, RequestOptions } from "./client";
export type { SessionTokenStore } from "./session-tokens";
