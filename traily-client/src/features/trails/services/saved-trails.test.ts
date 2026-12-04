import type { SqlDatabase } from "@/lib/db";
import { createTestDatabase } from "@/lib/db/testing/node-database";

import type { TrailDetails } from "../types";
import {
    createSavedTrails,
    MAX_SAVED_TRAILS,
    savedTrails,
} from "./saved-trails";
import { getTrailDetails, getTrailRoute } from "./trails-service";

/** A trail as the API will give it, unknown to the mock data. */
function trail(id: string): TrailDetails {
    const semnoz = getTrailDetails("semnoz");
    if (!semnoz) throw new Error("no semnoz");
    return { ...semnoz, id };
}

describe("saved trails", () => {
    let db: SqlDatabase;

    beforeEach(async () => {
        jest.useFakeTimers({ now: 1_000 });
        db = await createTestDatabase();
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    /** Stands for a launch of the app. */
    async function launch() {
        const trails = createSavedTrails(async () => db);
        await trails.load();
        return trails;
    }

    it("gives a saved trail back after a restart", async () => {
        await (await launch()).save(trail("a"));

        expect((await launch()).get("a")).toEqual(trail("a"));
        expect((await launch()).get("b")).toBeUndefined();
    });

    it("keeps the last trails picked", async () => {
        const trails = await launch();
        for (let i = 0; i <= MAX_SAVED_TRAILS; i++) {
            jest.setSystemTime(2_000 + i);
            await trails.save(trail(`trail-${i}`));
        }
        const kept = await launch();

        expect(MAX_SAVED_TRAILS).toBe(20);
        expect(kept.get("trail-0")).toBeUndefined();
        for (let i = 1; i <= MAX_SAVED_TRAILS; i++) {
            expect(kept.get(`trail-${i}`)).toBeDefined();
        }
    });

    it("keeps a trail picked again longer", async () => {
        const trails = await launch();
        for (let i = 0; i < MAX_SAVED_TRAILS; i++) {
            jest.setSystemTime(2_000 + i);
            await trails.save(trail(`trail-${i}`));
        }
        jest.setSystemTime(3_000);
        await trails.save(trail("trail-0"));
        jest.setSystemTime(3_001);
        await trails.save(trail("new"));
        const kept = await launch();

        expect(kept.get("trail-0")).toBeDefined();
        expect(kept.get("trail-1")).toBeUndefined();
    });

    it.each(["{", "null", '{"id":"b"}', '{"id":"b","route":[]}'])(
        "leaves out a trail it can't read: %s",
        async (data) => {
            const trails = await launch();
            await trails.save(trail("a"));
            await trails.save(trail("b"));
            await db.run("UPDATE saved_trails SET data = ? WHERE id = 'b'", [
                data,
            ]);
            const kept = await launch();

            expect(kept.get("a")).toBeDefined();
            expect(kept.get("b")).toBeUndefined();
        },
    );

    it.each([undefined, null, "extreme", "toString"])(
        "leaves out a trail whose difficulty is %s",
        async (difficulty) => {
            await (await launch()).save(trail("a"));
            await db.run("UPDATE saved_trails SET data = ?", [
                JSON.stringify({ ...trail("a"), difficulty }),
            ]);

            expect((await launch()).get("a")).toBeUndefined();
        },
    );

    it.each<[string, () => Promise<SqlDatabase | null>]>([
        ["no database", async () => null],
        ["a database that fails", () => Promise.reject(new Error("locked"))],
    ])("keeps trails in memory with %s", async (_name, getDb) => {
        const log = jest.spyOn(console, "log").mockImplementation(() => {});
        const trails = createSavedTrails(getDb);
        await trails.load();
        await trails.save(trail("a"));

        expect(trails.get("a")).toEqual(trail("a"));
        log.mockRestore();
    });
});

describe("trails the app doesn't know", () => {
    it("are read from the saved ones", async () => {
        const log = jest.spyOn(console, "log").mockImplementation(() => {});
        expect(getTrailDetails("from-api")).toBeUndefined();
        expect(getTrailRoute("from-api")).toBeUndefined();
        await savedTrails.save(trail("from-api"));

        expect(getTrailDetails("from-api")).toEqual(trail("from-api"));
        expect(getTrailRoute("from-api")).toMatchObject({
            id: "from-api",
            route: trail("from-api").route,
        });
        log.mockRestore();
    });
});
