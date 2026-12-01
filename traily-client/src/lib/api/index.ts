import { API_TIMEOUT_MS, API_URL } from "@/constants/config";
import { secureTokenStore } from "@/lib/secure-storage";
import { setAnonymous } from "@/store/session";

import { createApiClient } from "./client";
import { createSessionTokenStore } from "./session-tokens";

/** Tokens of the session, shared by the API client and the auth feature. */
export const sessionTokens = createSessionTokenStore(secureTokenStore);

export const apiClient = createApiClient({
    baseUrl: API_URL,
    timeoutMs: API_TIMEOUT_MS,
    tokens: sessionTokens,
    onSessionExpired: setAnonymous,
});

export { ApiError } from "./client";
export type { ApiClient, RequestOptions } from "./client";
export type { SessionTokenStore } from "./session-tokens";
