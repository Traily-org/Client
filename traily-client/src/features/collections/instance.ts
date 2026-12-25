import { apiClient } from "@/lib/api";

import { createCollectionApi } from "./api";

export const collectionApi = createCollectionApi(apiClient);
