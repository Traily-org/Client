import { describe, expect, it } from "vitest";

import { createPhotoId, type PendingPhoto, sendPending } from "./send-pending";

function fakeOutbox(names: string[]) {
    const remaining = new Set(names);
    const photos: PendingPhoto[] = names.map((name) => ({
        name,
        remove: () => remaining.delete(name),
    }));
    return { photos, remaining };
}

describe("sendPending", () => {
    it("removes every photo once uploaded", async () => {
        const { photos, remaining } = fakeOutbox(["a.jpg", "b.jpg"]);

        const report = await sendPending(photos, async () => {});

        expect(report).toEqual({ sent: 2, failed: 0 });
        expect(remaining.size).toBe(0);
    });

    it("keeps a failed photo and still sends the others", async () => {
        const { photos, remaining } = fakeOutbox(["a.jpg", "b.jpg", "c.jpg"]);

        const report = await sendPending(photos, async (photo) => {
            if (photo.name === "b.jpg") throw new Error("network down");
        });

        expect(report).toEqual({ sent: 2, failed: 1 });
        expect([...remaining]).toEqual(["b.jpg"]);
    });

    it("sends a kept photo on the next attempt, only once", async () => {
        const { photos, remaining } = fakeOutbox(["a.jpg"]);
        const uploaded: string[] = [];
        let online = false;
        const upload = async (photo: PendingPhoto) => {
            if (!online) throw new Error("offline");
            uploaded.push(photo.name);
        };

        await sendPending(photos, upload);
        online = true;
        await sendPending(
            photos.filter((p) => remaining.has(p.name)),
            upload,
        );

        expect(uploaded).toEqual(["a.jpg"]);
        expect(remaining.size).toBe(0);
    });
});

describe("createPhotoId", () => {
    it("returns distinct UUID v4 strings", () => {
        const ids = new Set(Array.from({ length: 100 }, createPhotoId));

        expect(ids.size).toBe(100);
        for (const id of ids) {
            expect(id).toMatch(
                /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
            );
        }
    });
});
