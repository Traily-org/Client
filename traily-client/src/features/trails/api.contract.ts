import type { ApiSchemas, Assignable, Expect } from "@/lib/api/contract";

import type { TrailDto } from "./api";

// What the API sends must fit the DTO mapTrail reads (see lib/api/contract).
export type TrailsContract = [
    Expect<Assignable<ApiSchemas["Trail"], TrailDto>>,
];
