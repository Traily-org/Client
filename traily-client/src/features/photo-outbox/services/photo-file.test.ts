import { contentTypeOf, createPhotoId } from "./photo-file";

describe("contentTypeOf", () => {
    it("maps the extensions the API accepts", () => {
        expect(contentTypeOf("a.jpg")).toBe("image/jpeg");
        expect(contentTypeOf("a.JPEG")).toBe("image/jpeg");
        expect(contentTypeOf("a.png")).toBe("image/png");
        expect(contentTypeOf("a.webp")).toBe("image/webp");
        expect(contentTypeOf("a.heic")).toBe("image/heic");
    });

    it("refuses other types", () => {
        expect(() => contentTypeOf("a.gif")).toThrow();
        expect(() => contentTypeOf("noextension")).toThrow();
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
