const CONTENT_TYPES: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    heic: "image/heic",
};

/**
 * The media type of a photo, from its file name. Throws for a type the API
 * refuses, so the photo stays in the outbox instead of being sent.
 */
export function contentTypeOf(name: string): string {
    const extension = name.match(/\.([^.]*)$/)?.[1]?.toLowerCase() ?? "";
    const type = CONTENT_TYPES[extension];
    if (!type) throw new Error(`unsupported photo type: ${name}`);
    return type;
}

/** Names the outbox files, so two photos never collide. */
export { createUuid as createPhotoId } from "@/utils/uuid";
