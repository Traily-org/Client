import { ApiError } from "@/lib/api/client";

import { createMemorySyncStore } from "./memory-sync-store";
import { createSyncEngine, type SyncEngine } from "./sync-engine";
import type { SyncAction } from "./types";

const networkCut = () => new ApiError(0, "network_error", "cut");

function setup() {
    const store = createMemorySyncStore();
    const user: { id: string | null } = { id: "user-a" };
    const calls: string[] = [];
    /** What sending each action does; nothing means a success. */
    const behavior = new Map<string, () => void | Promise<void>>();

    // A new engine on the same store stands for a restart of the app.
    function start() {
        const engine = createSyncEngine({
            store,
            getUserId: () => user.id,
            random: () => 1,
        });
        engine.registerHandler("test", async (action) => {
            calls.push(action.id);
            await behavior.get(action.id)?.();
        });
        return engine;
    }

    return { store, user, calls, behavior, start };
}

function add(engine: SyncEngine, id: string, dependsOn?: string) {
    return engine.enqueue({ id, kind: "test", payload: null, dependsOn });
}

const ids = (actions: SyncAction[]) => actions.map((action) => action.id);

describe("sync engine", () => {
    beforeEach(() => {
        jest.useFakeTimers({ now: 1_000_000 });
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    it("sends the oldest first, then forgets them", async () => {
        const { store, calls, start } = setup();
        const engine = start();
        await add(engine, "a");
        await add(engine, "b");
        await engine.wake();

        expect(calls).toEqual(["a", "b"]);
        expect(await store.list("user-a")).toEqual([]);
        expect(engine.getStatus()).toEqual({ pending: 0, failed: 0 });
    });

    it("stores nothing when nobody is signed in", async () => {
        const { store, user, calls, start } = setup();
        user.id = null;
        const engine = start();

        expect(await add(engine, "a")).toBe(false);
        await engine.wake();
        user.id = "user-a";
        expect(await store.list("user-a")).toEqual([]);
        expect(calls).toEqual([]);
    });

    it("keeps one action per id", async () => {
        const { behavior, start } = setup();
        const engine = start();
        let online = false;
        let sent = 0;
        behavior.set("a", () => {
            if (!online) throw networkCut();
            sent += 1;
        });
        expect(await add(engine, "a")).toBe(true);
        expect(await add(engine, "a")).toBe(true);
        await engine.wake();
        online = true;
        await engine.wake();

        expect(sent).toBe(1);
    });

    it("stops on a network cut and goes on once it is back", async () => {
        const { store, calls, behavior, start } = setup();
        let online = false;
        const cut = () => {
            if (!online) throw networkCut();
        };
        behavior.set("a", cut);
        behavior.set("b", cut);
        const engine = start();
        await add(engine, "a");
        await engine.wake();
        await add(engine, "b");
        await engine.wake();
        calls.length = 0;

        await engine.wake();
        expect(calls).toEqual(["a"]);
        expect(await store.list("user-a")).toMatchObject([
            { id: "a", status: "pending", attempts: 0 },
            { id: "b", status: "pending", attempts: 0 },
        ]);
        expect(engine.getStatus()).toEqual({ pending: 2, failed: 0 });

        online = true;
        await engine.wake();
        expect(calls).toEqual(["a", "a", "b"]);
        expect(await store.list("user-a")).toEqual([]);
    });

    it("does not let an action that times out hold the others", async () => {
        const { store, behavior, start } = setup();
        behavior.set("slow", () => {
            throw new ApiError(0, "timeout", "x");
        });
        const engine = start();
        await add(engine, "slow");
        await add(engine, "b");
        await engine.wake();
        await jest.advanceTimersByTimeAsync(2_000);

        expect(ids(await store.list("user-a"))).toEqual(["slow"]);
    });

    it("resumes after a restart in the middle of a send", async () => {
        const { store, start } = setup();
        const first = start();
        first.registerHandler("steps", async (_action, { saveProgress }) => {
            await saveProgress({ step: 1 });
            await new Promise(() => {});
        });
        await first.enqueue({ id: "a", kind: "steps", payload: { n: 1 } });
        await jest.advanceTimersByTimeAsync(0);

        const second = start();
        const resumed: SyncAction[] = [];
        second.registerHandler("steps", async (action) => {
            resumed.push(action);
        });
        await second.wake();

        expect(resumed).toMatchObject([
            { id: "a", payload: { n: 1 }, progress: { step: 1 } },
        ]);
        expect(await store.list("user-a")).toEqual([]);
    });

    it("sends an action only after the one it depends on", async () => {
        const { calls, behavior, start } = setup();
        behavior.set("session", () => {
            throw new ApiError(404, "NOT_FOUND", "x");
        });
        const engine = start();
        await add(engine, "session");
        await add(engine, "photo", "session");
        await add(engine, "c");
        await engine.wake();

        expect(calls).toEqual(["session", "c"]);
        expect(engine.getStatus()).toEqual({ pending: 1, failed: 1 });

        behavior.delete("session");
        await engine.retryNow();
        expect(calls).toEqual(["session", "c", "session", "photo"]);
        expect(engine.getStatus()).toEqual({ pending: 0, failed: 0 });
    });

    it("retries a server error with a growing delay", async () => {
        const { calls, behavior, start } = setup();
        behavior.set("a", () => {
            throw new ApiError(503, "http_error", "x");
        });
        const engine = start();
        await add(engine, "a");
        await engine.wake();
        expect(calls).toHaveLength(1);

        await jest.advanceTimersByTimeAsync(1_999);
        expect(calls).toHaveLength(1);
        await jest.advanceTimersByTimeAsync(1);
        expect(calls).toHaveLength(2);

        await jest.advanceTimersByTimeAsync(3_999);
        expect(calls).toHaveLength(2);
        await jest.advanceTimersByTimeAsync(1);
        expect(calls).toHaveLength(3);
    });

    it("waits as long as the server asks, even when woken", async () => {
        const { calls, behavior, start } = setup();
        behavior.set("a", () => {
            throw new ApiError(429, "RATE_LIMITED", "x", 30_000);
        });
        const engine = start();
        await add(engine, "a");
        await engine.wake();
        await jest.advanceTimersByTimeAsync(29_999);
        await engine.wake();
        expect(calls).toHaveLength(1);

        await jest.advanceTimersByTimeAsync(1);
        expect(calls).toHaveLength(2);
    });

    it("does not hammer a server that asks to wait for nothing", async () => {
        const { calls, behavior, start } = setup();
        behavior.set("a", () => {
            throw new ApiError(429, "RATE_LIMITED", "x", 0);
        });
        const engine = start();
        await add(engine, "a");
        await engine.wake();
        await jest.advanceTimersByTimeAsync(1_999);

        expect(calls).toHaveLength(1);
    });

    it.each([
        [401, "UNAUTHORIZED"],
        [403, "ACCOUNT_BANNED"],
    ])("pauses when the session is refused (%i %s)", async (status, code) => {
        const { store, calls, behavior, start } = setup();
        behavior.set("a", () => {
            throw new ApiError(status, code, "x");
        });
        const engine = start();
        await add(engine, "a");
        await engine.wake();
        const before = calls.length;
        await jest.advanceTimersByTimeAsync(600_000);
        expect(calls).toHaveLength(before);
        expect(await store.list("user-a")).toMatchObject([
            { status: "pending", attempts: 0 },
        ]);

        behavior.delete("a");
        await engine.wake();
        expect(await store.list("user-a")).toEqual([]);
    });

    it("keeps a refused action until asked to try again", async () => {
        const { store, calls, behavior, start } = setup();
        behavior.set("a", () => {
            throw new ApiError(400, "VALIDATION_ERROR", "x");
        });
        const engine = start();
        await add(engine, "a");
        await engine.wake();
        await engine.wake();
        await jest.advanceTimersByTimeAsync(600_000);
        expect(calls).toHaveLength(1);
        expect(engine.getStatus()).toEqual({ pending: 0, failed: 1 });

        behavior.delete("a");
        await engine.retryNow();
        expect(await store.list("user-a")).toEqual([]);
    });

    it("only sends the actions of the signed-in user", async () => {
        const { store, user, calls, behavior, start } = setup();
        behavior.set("a", () => {
            throw networkCut();
        });
        const engine = start();
        await add(engine, "a");
        await engine.wake();
        calls.length = 0;
        behavior.delete("a");

        user.id = "user-b";
        await engine.wake();
        expect(calls).toEqual([]);
        expect(engine.getStatus()).toEqual({ pending: 0, failed: 0 });

        user.id = "user-a";
        await engine.wake();
        expect(calls).toEqual(["a"]);
        expect(await store.list("user-a")).toEqual([]);
    });

    it("leaves an action untouched when the account changes during its send", async () => {
        const { store, user, start } = setup();
        const engine = start();
        const reached: string[] = [];
        engine.registerHandler("steps", async (_action, { checkActive }) => {
            checkActive();
            reached.push("first request");
            user.id = "user-b";
            checkActive();
            reached.push("second request");
        });
        await engine.enqueue({ id: "a", kind: "steps", payload: null });
        await engine.wake();

        expect(reached).toEqual(["first request"]);
        expect(await store.list("user-a")).toMatchObject([
            { status: "pending", attempts: 0, lastError: null },
        ]);
    });

    it("does not blame an action for an error due to a sign out", async () => {
        const { store, user, behavior, start } = setup();
        const engine = start();
        behavior.set("a", () => {
            user.id = null;
            throw new ApiError(404, "NOT_FOUND", "x");
        });
        await add(engine, "a");
        await engine.wake();

        expect(await store.list("user-a")).toMatchObject([
            { status: "pending", lastError: null },
        ]);
    });

    it("sends once when woken twice at the same time", async () => {
        const { calls, start } = setup();
        const engine = start();
        await add(engine, "a");
        await Promise.all([engine.wake(), engine.wake()]);

        expect(calls).toEqual(["a"]);
    });

    it("sends an action added while another is being sent", async () => {
        const { calls, behavior, start } = setup();
        const engine = start();
        behavior.set("a", async () => {
            await add(engine, "b");
        });
        await add(engine, "a");
        await engine.wake();

        expect(calls).toEqual(["a", "b"]);
    });

    it("skips a kind nobody handles", async () => {
        const { store, calls, start } = setup();
        const engine = start();
        await engine.enqueue({ id: "x", kind: "unknown", payload: null });
        await add(engine, "a");
        await engine.wake();

        expect(calls).toEqual(["a"]);
        expect(await store.list("user-a")).toMatchObject([
            { id: "x", status: "pending", attempts: 0 },
        ]);
    });

    it("tells its listeners when the counts change, and only then", async () => {
        const { behavior, start } = setup();
        behavior.set("a", () => {
            throw networkCut();
        });
        const engine = start();
        const seen: number[] = [];
        const unsubscribe = engine.subscribe(() =>
            seen.push(engine.getStatus().pending),
        );
        await add(engine, "a");
        await engine.wake();
        const status = engine.getStatus();
        await engine.wake();
        expect(engine.getStatus()).toBe(status);

        behavior.delete("a");
        await engine.wake();
        unsubscribe();
        await add(engine, "b");
        expect(seen).toEqual([1, 0]);
    });

    it("counts the actions added during a long send", async () => {
        const { behavior, start } = setup();
        behavior.set("a", () => new Promise(() => {}));
        const engine = start();
        await add(engine, "a");
        await jest.advanceTimersByTimeAsync(0);
        await add(engine, "b");
        await add(engine, "c");

        expect(engine.getStatus()).toEqual({ pending: 3, failed: 0 });
    });

    it("shows at once that a refused action goes again", async () => {
        const { behavior, start } = setup();
        behavior.set("a", () => {
            throw new ApiError(400, "VALIDATION_ERROR", "x");
        });
        const engine = start();
        await add(engine, "a");
        await engine.wake();
        behavior.set("slow", () => new Promise(() => {}));
        await add(engine, "slow");
        await jest.advanceTimersByTimeAsync(0);
        expect(engine.getStatus()).toEqual({ pending: 1, failed: 1 });

        void engine.retryNow();
        await jest.advanceTimersByTimeAsync(0);
        expect(engine.getStatus()).toEqual({ pending: 2, failed: 0 });
    });

    it("survives a storage failure", async () => {
        const log = jest.spyOn(console, "log").mockImplementation(() => {});
        const { store, calls, start } = setup();
        const engine = start();
        await add(engine, "a");
        await engine.wake();
        const list = jest
            .spyOn(store, "list")
            .mockRejectedValue(new Error("disk"));
        await expect(engine.wake()).resolves.toBeUndefined();
        await expect(engine.retryNow()).resolves.toBeUndefined();

        list.mockRestore();
        await add(engine, "b");
        await engine.wake();
        expect(calls).toEqual(["a", "b"]);
        log.mockRestore();
    });
});
