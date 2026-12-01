import type { ApiSchemas, Assignable, Expect } from "@/lib/api/contract";

import type { Identification, PhotoUpload } from "./photo-api";

// What the API sends must fit the photo DTOs (see lib/api/contract).
export type PhotoContract = [
    Expect<Assignable<ApiSchemas["Identification"], Identification>>,
    // The schema named PhotoUpload is the whole POST /photos answer; the
    // client's PhotoUpload is its `upload` part.
    Expect<Assignable<ApiSchemas["PhotoUpload"]["upload"], PhotoUpload>>,
];
