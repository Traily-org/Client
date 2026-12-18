import { apiClient } from "@/lib/api";
import { ApiError } from "@/lib/api/client";

import {
    createFakePhotoServer,
    DAISY,
    type PhotoStep,
} from "../testing/fake-photo-server";
import {
    type PhotoResume,
    type PhotoUpload,
    type PutPhoto,
    sendPhoto,
    UPLOAD_MAX_MS,
    UPLOAD_STALL_MS,
} from "./photo-api";

jest.mock("@/lib/api", () => ({ apiClient: { request: jest.fn() } }));

describe("sendPhoto", () => {
    let server: ReturnType<typeof createFakePhotoServer>;
    let resume: PhotoResume;

    beforeEach(() => {
        jest.mocked(apiClient.request).mockReset();
        server = createFakePhotoServer();
        jest.mocked(apiClient.request).mockImplementation(
            server.request as typeof apiClient.request,
        );
        // What the queue keeps between two attempts.
        resume = {
            photoId: null,
            async savePhotoId(photoId) {
                resume.photoId = photoId;
            },
            checkActive: () => {},
        };
    });

    function send(put: PutPhoto = server.put) {
        return sendPhoto("image/jpeg", 1_000, put, resume);
    }

    it("sends a photo and returns what the AI found", async () => {
        const put = jest.fn(async (upload: PhotoUpload) => {
            // Kept before the upload: it may be cut.
            expect(resume.photoId).toBe("server-1");
            return server.put(upload);
        });

        await expect(send(put)).resolves.toEqual(DAISY);
        expect(put).toHaveBeenCalledTimes(1);
        expect(server.confirmedCount()).toBe(1);
    });

    it("asks for the upload, then confirms with a long timeout", async () => {
        await send();

        expect(apiClient.request).toHaveBeenNthCalledWith(1, "/photos", {
            method: "POST",
            body: { content_type: "image/jpeg", size_bytes: 1_000 },
        });
        expect(apiClient.request).toHaveBeenNthCalledWith(
            2,
            "/photos/server-1/confirm",
            { method: "POST", timeoutMs: 45_000 },
        );
    });

    it("gives no identification when the AI is unavailable", async () => {
        jest.mocked(apiClient.request)
            .mockResolvedValueOnce({
                photo: { id: "p1" },
                upload: {
                    method: "PUT",
                    url: "https://s.test/p1",
                    headers: {},
                },
            })
            .mockResolvedValueOnce({ identification: null });

        await expect(send(async () => 204)).resolves.toBeNull();
    });

    it.each<PhotoStep>(["request", "put", "confirm"])(
        "does not duplicate a photo when the answer of the %s is lost",
        async (step) => {
            server.loseNextAnswer(step);
            await expect(send()).rejects.toThrow("cut");
            await send();

            expect(server.confirmedCount()).toBe(1);
        },
    );

    it("confirms first when the file may have arrived", async () => {
        server.loseNextAnswer("put");
        await expect(send()).rejects.toThrow("cut");
        server.requests.length = 0;
        await expect(send()).resolves.toEqual(DAISY);

        expect(server.requests).toEqual(["POST /photos/server-1/confirm"]);
    });

    it("starts over when the server dropped the photo meanwhile", async () => {
        server.loseNextAnswer("put");
        await expect(send()).rejects.toThrow("cut");
        server.purge("server-1");

        await expect(send()).resolves.toEqual(DAISY);
        expect(resume.photoId).toBe("server-2");
        expect(server.confirmedCount()).toBe(1);
    });

    it("leaves a refused photo to the queue", async () => {
        resume.photoId = "server-1";
        const refused = new ApiError(400, "VALIDATION_ERROR", "not an image");
        jest.mocked(apiClient.request).mockRejectedValue(refused);

        await expect(send()).rejects.toBe(refused);
        expect(apiClient.request).toHaveBeenCalledTimes(1);
    });

    it("tries again later when the storage refuses the file", async () => {
        const failure: unknown = await send(async () => 403).catch((e) => e);

        expect(failure).toBeInstanceOf(Error);
        expect(failure).not.toBeInstanceOf(ApiError);
        expect(server.confirmedCount()).toBe(0);
    });

    it("tries again later when the file isn't there yet after its upload", async () => {
        // Says it has the file, without it.
        const failure: unknown = await send(async () => 200).catch((e) => e);

        // Not an ApiError: the queue would take a 409 for a refusal.
        expect(failure).toBeInstanceOf(Error);
        expect(failure).not.toBeInstanceOf(ApiError);
    });

    it("takes a dropped upload for a network cut", async () => {
        server.loseNextAnswer("put");

        // The queue then goes on as soon as the network is back.
        await expect(send()).rejects.toMatchObject({
            status: 0,
            code: "network_error",
        });
    });

    it("does not take a file that can't be read for a network cut", async () => {
        const unreadable = new Error("can't read the file");
        const put = () => Promise.reject(unreadable);

        await expect(send(put)).rejects.toBe(unreadable);
    });

    it("cancels an upload that stalls", async () => {
        jest.useFakeTimers();
        const failed = jest.fn();
        let signal: AbortSignal | undefined;
        send((_upload, control) => {
            signal = control.signal;
            return new Promise(() => {});
        }).catch(failed);
        await jest.advanceTimersByTimeAsync(UPLOAD_STALL_MS - 1);
        expect(failed).not.toHaveBeenCalled();

        await jest.advanceTimersByTimeAsync(1);
        expect(failed).toHaveBeenCalledWith(
            expect.objectContaining({ status: 0, code: "timeout" }),
        );
        expect(signal?.aborted).toBe(true);
        jest.useRealTimers();
    });

    it("lets a slow upload end while it moves on", async () => {
        jest.useFakeTimers();
        const sent = send(async (upload, control) => {
            for (let minute = 0; minute < 10; minute++) {
                await new Promise((resolve) => setTimeout(resolve, 50_000));
                control.onProgress();
            }
            expect(control.signal.aborted).toBe(false);
            return server.put(upload);
        });
        await jest.advanceTimersByTimeAsync(500_000);

        await expect(sent).resolves.toEqual(DAISY);
        jest.useRealTimers();
    });

    it("cancels an upload before its url expires", async () => {
        jest.useFakeTimers();
        const failed = jest.fn();
        send((_upload, control) => {
            setInterval(control.onProgress, 10_000);
            return new Promise(() => {});
        }).catch(failed);
        await jest.advanceTimersByTimeAsync(UPLOAD_MAX_MS);

        expect(failed).toHaveBeenCalled();
        jest.useRealTimers();
    });

    it("does not upload a photo asked for another account", async () => {
        const put = jest.fn(server.put);
        let calls = 0;
        resume.checkActive = () => {
            // Signed out while the server was answering.
            calls += 1;
            if (calls > 1) throw new Error("other account");
        };

        await expect(send(put)).rejects.toThrow("other account");
        expect(put).not.toHaveBeenCalled();
        expect(resume.photoId).toBeNull();
    });

    it("stops before the next request when the account changes", async () => {
        let active = true;
        resume.checkActive = () => {
            if (!active) throw new Error("other account");
        };
        const put = async (upload: PhotoUpload) => {
            active = false;
            return server.put(upload);
        };

        await expect(send(put)).rejects.toThrow("other account");
        await expect(send()).rejects.toThrow("other account");
        expect(server.requests).toEqual(["POST /photos"]);
    });
});
