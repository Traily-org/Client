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
    sendPhoto,
    UPLOAD_TIMEOUT_MS,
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

    function send(put: (upload: PhotoUpload) => Promise<number> = server.put) {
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

    it("gives up on an upload that never answers", async () => {
        jest.useFakeTimers();
        const failed = jest.fn();
        send(() => new Promise(() => {})).catch(failed);
        await jest.advanceTimersByTimeAsync(UPLOAD_TIMEOUT_MS - 1);
        expect(failed).not.toHaveBeenCalled();
        await jest.advanceTimersByTimeAsync(1);
        expect(failed).toHaveBeenCalled();
        jest.useRealTimers();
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
