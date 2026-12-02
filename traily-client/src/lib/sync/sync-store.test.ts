import type { SqlDatabase } from "@/lib/db";
import { createTestDatabase } from "@/lib/db/testing/node-database";

import { createMemorySyncStore } from "./memory-sync-store";
import { createSqlSyncStore } from "./sql-sync-store";
import type { SyncAction, SyncStore } from "./types";

function action(id: string, changes: Partial<SyncAction> = {}): SyncAction {
    return {
        id,
        userId: "user-a",
        kind: "test",
        payload: { name: `${id}.jpg`, tags: ["é", "'"] },
        progress: null,
        dependsOn: null,
        status: "pending",
        attempts: 0,
        nextAttemptAt: 0,
        lastError: null,
        createdAt: 1_000,
        ...changes,
    };
}

describe.each<[string, () => Promise<SyncStore>]>([
    ["memory", async () => createMemorySyncStore()],
    ["SQLite", async () => createSqlSyncStore(await createTestDatabase())],
])("sync store in %s", (_name, create) => {
    let store: SyncStore;

    beforeEach(async () => {
        store = await create();
    });

    it("gives the actions back as they were, oldest first", async () => {
        const first = action("z", { dependsOn: "y", progress: { step: 2 } });
        const second = action("a", { payload: null });
        await store.add(first);
        await store.add(second);

        expect(await store.list("user-a")).toEqual([first, second]);
    });

    it("keeps the first action of an id", async () => {
        await store.add(action("a"));
        await store.add(action("a", { payload: "other", attempts: 3 }));

        expect(await store.list("user-a")).toEqual([action("a")]);
    });

    it("only changes what it is given", async () => {
        await store.add(action("a"));
        await store.add(action("b"));
        await store.update("a", { progress: { step: 1 }, attempts: 2 });
        await store.update("a", { status: "failed", lastError: "400 X" });
        await store.update("a", { nextAttemptAt: 5_000 });
        await store.update("a", {});

        expect(await store.list("user-a")).toEqual([
            action("a", {
                progress: { step: 1 },
                attempts: 2,
                status: "failed",
                lastError: "400 X",
                nextAttemptAt: 5_000,
            }),
            action("b"),
        ]);
    });

    it("forgets a progress set back to null", async () => {
        await store.add(action("a", { progress: { step: 1 } }));
        await store.update("a", { progress: null });

        expect(await store.list("user-a")).toEqual([action("a")]);
    });

    it("keeps the accounts apart", async () => {
        await store.add(action("a"));
        await store.add(action("b", { userId: "user-b" }));

        expect(await store.list("user-b")).toEqual([
            action("b", { userId: "user-b" }),
        ]);
    });

    it("removes an action", async () => {
        await store.add(action("a"));
        await store.add(action("b"));
        await store.remove("a");

        expect(await store.list("user-a")).toEqual([action("b")]);
    });
});

describe("sync store in SQLite, across restarts", () => {
    let db: SqlDatabase;

    beforeEach(async () => {
        db = await createTestDatabase();
        await createSqlSyncStore(db).add(action("a"));
    });

    it("finds the queue again", async () => {
        expect(await createSqlSyncStore(db).list("user-a")).toEqual([
            action("a"),
        ]);
    });

    it("reads a damaged progress as none", async () => {
        await db.run("UPDATE sync_actions SET progress = '{'");

        expect(await createSqlSyncStore(db).list("user-a")).toEqual([
            action("a"),
        ]);
    });
});
