import { createSqlDatabase, type SqlDatabase } from "./sql-database";
import { createNodeRawDatabase } from "./testing/node-database";

describe("createSqlDatabase", () => {
    let db: SqlDatabase;

    beforeEach(async () => {
        db = createSqlDatabase(createNodeRawDatabase());
        await db.run("CREATE TABLE t (v INTEGER)");
    });

    it("runs a query issued during a transaction after it", async () => {
        const tx = db.transaction(async (t) => {
            await t.run("INSERT INTO t VALUES (?)", [1]);
            await Promise.resolve();
            await t.run("INSERT INTO t VALUES (?)", [2]);
        });
        const read = db.all<{ v: number }>("SELECT v FROM t");
        await tx;

        expect((await read).map((row) => row.v)).toEqual([1, 2]);
    });

    it("rolls back a failed transaction and keeps working", async () => {
        await expect(
            db.transaction(async (t) => {
                await t.run("INSERT INTO t VALUES (1)");
                throw new Error("stop");
            }),
        ).rejects.toThrow("stop");
        await db.run("INSERT INTO t VALUES (3)");

        expect(await db.all("SELECT v FROM t")).toEqual([{ v: 3 }]);
    });

    it("keeps working after a failed query", async () => {
        await expect(db.run("NOT SQL")).rejects.toThrow();

        expect(await db.all("SELECT v FROM t")).toEqual([]);
    });
});
