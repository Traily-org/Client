import { apiClient } from "@/lib/api";
import type { NewSyncAction } from "@/lib/sync";
import { createMemorySyncStore } from "@/lib/sync/memory-sync-store";
import { createSyncEngine } from "@/lib/sync/sync-engine";
import { PermanentSyncError } from "@/lib/sync/sync-errors";

import {
    createFakePhotoServer,
    DAISY,
    type PhotoStep,
} from "../testing/fake-photo-server";
import { type OutboxPhoto, listPendingPhotos } from "./photo-outbox";
import {
    enqueuePendingPhotos,
    enqueuePhotos,
    PHOTO_KIND,
    sendPhotoAction,
} from "./photo-sync";
import { getSentPhotos } from "./sent-photos";

jest.mock("@/lib/api", () => ({ apiClient: { request: jest.fn() } }));
jest.mock("./photo-outbox", () => ({ listPendingPhotos: jest.fn() }));

describe("photos through the sync queue", () => {
    let server: ReturnType<typeof createFakePhotoServer>;
    let outbox: Map<string, OutboxPhoto>;
    let store: ReturnType<typeof createMemorySyncStore>;
    let engine: ReturnType<typeof createSyncEngine>;

    function addPhoto(name: string, markSent?: () => string) {
        outbox.set(name, {
            name,
            sizeBytes: 1_000,
            upload: (request) => server.put(request),
            markSent() {
                const uri = markSent?.() ?? `file:///sent/${name}`;
                outbox.delete(name);
                return uri;
            },
        });
    }

    // Stands for a launch of the app: the engine of the one before is dead,
    // whatever it was sending.
    let launch = 0;
    function start() {
        launch += 1;
        const current = launch;
        engine = createSyncEngine({
            store,
            getUserId: () => (current === launch ? "user-a" : null),
            random: () => 1,
        });
        engine.registerHandler(PHOTO_KIND, sendPhotoAction);
    }

    beforeEach(() => {
        jest.useFakeTimers();
        server = createFakePhotoServer();
        jest.mocked(apiClient.request).mockImplementation(
            server.request as typeof apiClient.request,
        );
        outbox = new Map();
        jest.mocked(listPendingPhotos).mockImplementation(() => [
            ...outbox.values(),
        ]);
        store = createMemorySyncStore();
        start();
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    it("sends a photo and shows what the AI found", async () => {
        addPhoto("a.jpg");
        await enqueuePendingPhotos(engine, async () => true);
        await engine.wake();

        expect(server.confirmedCount()).toBe(1);
        expect(getSentPhotos()[0]).toEqual({
            photoUri: "file:///sent/a.jpg",
            identification: DAISY,
        });
    });

    it("sends 50 photos through cuts and restarts, each once", async () => {
        for (let i = 0; i < 50; i++) addPhoto(`photo-${i}.jpg`);
        await enqueuePendingPhotos(engine, async () => true);
        const steps: PhotoStep[] = ["request", "put", "confirm"];
        for (let round = 0; outbox.size > 0 && round < 200; round++) {
            server.loseNextAnswer(steps[round % 3]);
            if (round % 10 === 0) {
                start();
                await enqueuePendingPhotos(engine, async () => true);
            }
            await engine.wake();
        }

        expect(server.confirmedCount()).toBe(50);
        expect(outbox.size).toBe(0);
        expect(await store.list("user-a")).toEqual([]);
    });

    it("queues the photos already in the outbox, once each", async () => {
        addPhoto("a.jpg");
        addPhoto("b.png");
        jest.mocked(apiClient.request).mockReturnValue(new Promise(() => {}));
        await enqueuePendingPhotos(engine, async () => true);
        await enqueuePendingPhotos(engine, async () => true);

        expect(await store.list("user-a")).toMatchObject([
            { id: "a", kind: PHOTO_KIND, payload: { name: "a.jpg" } },
            { id: "b", kind: PHOTO_KIND, payload: { name: "b.png" } },
        ]);
    });

    it("leaves the photos of earlier launches alone without a database", async () => {
        // Nothing tells whose they are, nor what the server already has.
        addPhoto("old.jpg");
        await enqueuePendingPhotos(engine, async () => false);
        addPhoto("new.jpg");
        await enqueuePhotos(["new.jpg"], engine);
        await engine.wake();

        expect([...outbox.keys()]).toEqual(["old.jpg"]);
        expect(server.confirmedCount()).toBe(1);
    });

    it("forgets an action whose photo already left the outbox", async () => {
        // The app was killed right after the photo was sent.
        addPhoto("a.jpg");
        const queue = {
            enqueue: (action: NewSyncAction) =>
                store
                    .add({
                        ...action,
                        userId: "user-a",
                        progress: { photoId: "server-1" },
                        dependsOn: null,
                        status: "pending",
                        attempts: 0,
                        nextAttemptAt: 0,
                        lastError: null,
                        createdAt: 0,
                    })
                    .then(() => true),
        };
        await enqueuePendingPhotos(queue, async () => true);
        outbox.clear();
        await engine.wake();

        expect(server.requests).toEqual([]);
        expect(await store.list("user-a")).toEqual([]);
    });

    it("sends a photo once even when its file can't be moved at first", async () => {
        let full = true;
        addPhoto("a.jpg", () => {
            if (full) throw new Error("disk full");
            return "file:///sent/a.jpg";
        });
        await enqueuePendingPhotos(engine, async () => true);
        await engine.wake();
        expect(await store.list("user-a")).toHaveLength(1);

        full = false;
        await engine.retryNow();
        expect(await store.list("user-a")).toEqual([]);
        expect(server.confirmedCount()).toBe(1);
    });

    it("keeps what the AI found when the file can't be moved at first", async () => {
        let full = true;
        addPhoto("kept.jpg", () => {
            if (full) throw new Error("disk full");
            return "file:///sent/kept.jpg";
        });
        await enqueuePendingPhotos(engine, async () => true);
        await engine.wake();

        full = false;
        start();
        await engine.retryNow();
        expect(getSentPhotos()[0]).toEqual({
            photoUri: "file:///sent/kept.jpg",
            identification: DAISY,
        });
    });

    it("shows a sent photo even when its progress can't be saved", async () => {
        addPhoto("unsaved.jpg");
        const update = store.update;
        store.update = async (id, patch) => {
            const progress = patch.progress as { confirmed?: boolean } | null;
            if (progress?.confirmed) throw new Error("disk full");
            await update(id, patch);
        };
        await enqueuePendingPhotos(engine, async () => true);
        await engine.wake();

        expect(getSentPhotos()[0]).toEqual({
            photoUri: "file:///sent/unsaved.jpg",
            identification: DAISY,
        });
        expect(await store.list("user-a")).toEqual([]);
    });

    it("reports a file it can't read, and sends the others", async () => {
        addPhoto("broken.jpg");
        addPhoto("good.jpg");
        const broken = outbox.get("broken.jpg");
        if (broken) {
            broken.upload = () =>
                Promise.reject(new PermanentSyncError("can't read the file"));
        }
        await enqueuePendingPhotos(engine, async () => true);
        await engine.wake();

        expect(engine.getStatus()).toEqual({ pending: 0, failed: 1 });
        expect([...outbox.keys()]).toEqual(["broken.jpg"]);
    });

    it("fails for good on a type the API refuses", async () => {
        addPhoto("a.gif");
        await enqueuePendingPhotos(engine, async () => true);
        await engine.wake();

        expect(server.requests).toEqual([]);
        expect(await store.list("user-a")).toMatchObject([
            { status: "failed" },
        ]);
    });
});
