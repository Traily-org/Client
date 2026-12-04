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

/** UUID v4 naming the outbox files, so two photos never collide. */
export function createPhotoId(): string {
    // shortcut: Math.random is not a secure source; fine for a local file name, switch to expo-crypto if ids must be unguessable.
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
}
