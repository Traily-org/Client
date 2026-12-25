import { createUuid, isUuid } from "./uuid";

describe("uuid", () => {
    it("creates distinct v4 ids", () => {
        const ids = Array.from({ length: 100 }, createUuid);
        expect(new Set(ids).size).toBe(100);
        for (const id of ids) {
            expect(id).toMatch(
                /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
            );
        }
    });

    it("tells an id of the server from one of the app's demo trails", () => {
        expect(isUuid("20000000-0000-4000-8000-000000000001")).toBe(true);
        expect(isUuid("semnoz")).toBe(false);
    });
});
