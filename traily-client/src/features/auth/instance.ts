import { apiClient, sessionTokens } from "@/lib/api";
import { secureUserCache } from "@/lib/secure-storage";

import { createAuthApi } from "./api";
import { createSessionService } from "./session";

export const authApi = createAuthApi(apiClient);
export const session = createSessionService(
    authApi,
    sessionTokens,
    secureUserCache,
);
