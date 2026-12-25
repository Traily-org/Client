import { openDatabase } from "./database";
import { migrate, MIGRATIONS } from "./migrations";
import type { RawDatabase } from "./sql-database";
import { createNodeRawDatabase } from "./testing/node-database";

describe("migrate", () => {
    let raw: RawDatabase;

    beforeEach(() => {
        raw = createNodeRawDatabase();
    });

    function version() {
        return raw.getAllAsync("PRAGMA user_version", []);
    }

    it("creates the tables and records the version", async () => {
        await migrate(raw);

        const tables = await raw.getAllAsync<{ name: string }>(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
            [],
        );
        expect(tables.map((table) => table.name)).toEqual([
            "hike",
            "hike_fixes",
            "hike_points",
            "saved_trails",
            "sync_actions",
        ]);
        expect(await version()).toEqual([{ user_version: MIGRATIONS.length }]);
    });

    it("only runs the missing migrations, and none twice", async () => {
        const first = "CREATE TABLE a (v)";
        const both = [first, "CREATE TABLE b (v)"];
        await migrate(raw, [first]);
        await migrate(raw, both);
        await migrate(raw, both);

        expect(await version()).toEqual([{ user_version: 2 }]);
    });

    it("leaves a failed migration out whole", async () => {
        await expect(
            migrate(raw, ["CREATE TABLE a (v)", "CREATE TABLE b (v); NOT SQL"]),
        ).rejects.toThrow();
        expect(await version()).toEqual([{ user_version: 1 }]);

        // Nothing left behind: the next launch can run it again.
        await migrate(raw, ["CREATE TABLE a (v)", "CREATE TABLE b (v)"]);
        expect(await version()).toEqual([{ user_version: 2 }]);
    });
});

describe("openDatabase", () => {
    it("opens as null when SQLite is unavailable", async () => {
        const log = jest.spyOn(console, "log").mockImplementation(() => {});

        await expect(openDatabase()).resolves.toBeNull();
        expect(log).toHaveBeenCalledWith(
            expect.stringContaining("[db] not opened"),
        );
        log.mockRestore();
    });
});
