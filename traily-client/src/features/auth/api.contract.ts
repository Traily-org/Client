import type { ApiSchemas, Assignable, Expect } from "@/lib/api/contract";

import type { AuthResponseDto, UserDto } from "./api";

// What the API sends must fit the DTOs the mappers read (see lib/api/contract).
export type AuthContract = [
    Expect<Assignable<ApiSchemas["User"], UserDto>>,
    Expect<Assignable<ApiSchemas["AuthResponse"], AuthResponseDto>>,
];
