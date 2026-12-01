import { apiClient } from "@/lib/api";
import { secureTokenStore } from "@/lib/secure-storage";

import { createAuthApi } from "./api";
import { createSessionService } from "./session";

export const authApi = createAuthApi(apiClient);
export const session = createSessionService(authApi, secureTokenStore);
