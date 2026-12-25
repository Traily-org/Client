/** UUID v4, for what the app names itself before the server knows it. */
export function createUuid(): string {
    // shortcut: Math.random is not a secure source; fine as long as knowing an id gives no access, switch to expo-crypto otherwise.
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
    return UUID.test(value);
}
