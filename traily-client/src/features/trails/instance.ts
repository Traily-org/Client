import { API_MOCK } from "@/constants/config";
import { apiClient } from "@/lib/api";

import { createTrailsApi, type TrailsApi } from "./api";
import { createMockTrailsApi } from "./mock";

/** The trails API, or its mock when EXPO_PUBLIC_API_MOCK=true. */
export const trailsApi: TrailsApi = API_MOCK
    ? createMockTrailsApi()
    : createTrailsApi(apiClient);
