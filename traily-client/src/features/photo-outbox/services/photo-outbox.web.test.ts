import { PermanentSyncError } from "@/lib/sync";

import type { UploadControl } from "./photo-api";
import { putFile } from "./photo-outbox.web";

/** The browser's request, driven by the tests. */
class FakeRequest {
    static last: FakeRequest;
    upload: { onprogress?: () => void } = {};
    onload?: () => void;
    onerror?: () => void;
    onabort?: () => void;
    status = 0;
    headers: Record<string, string> = {};
    open = jest.fn();
    send = jest.fn();
    abort = jest.fn(() => this.onabort?.());
    constructor() {
        FakeRequest.last = this;
    }
    setRequestHeader(name: string, value: string) {
        this.headers[name] = value;
    }
}

const REQUEST = {
    method: "PUT",
    url: "https://storage.test/a",
    headers: { "Content-Type": "image/jpeg" },
};

describe("upload of a photo on the web", () => {
    const original = globalThis.XMLHttpRequest;
    let controller: AbortController;
    let control: UploadControl;
    let readable: boolean;

    beforeEach(() => {
        globalThis.XMLHttpRequest =
            FakeRequest as unknown as typeof XMLHttpRequest;
        controller = new AbortController();
        control = { signal: controller.signal, onProgress: jest.fn() };
        readable = true;
    });
    afterEach(() => {
        globalThis.XMLHttpRequest = original;
    });

    const file = {
        slice: () => ({
            arrayBuffer: async () => {
                if (!readable) throw new Error("NotReadableError");
                return new ArrayBuffer(1);
            },
        }),
    } as unknown as File;

    it("sends the file with the signed headers, and returns the status", async () => {
        const sent = putFile(file, REQUEST, control);
        const request = FakeRequest.last;
        expect(request.open).toHaveBeenCalledWith("PUT", REQUEST.url);
        expect(request.headers).toEqual(REQUEST.headers);
        expect(request.send).toHaveBeenCalledWith(file);

        request.status = 200;
        request.onload?.();
        await expect(sent).resolves.toBe(200);
    });

    it("tells that a slow upload moves on", async () => {
        const sent = putFile(file, REQUEST, control);
        FakeRequest.last.upload.onprogress?.();
        FakeRequest.last.upload.onprogress?.();
        expect(control.onProgress).toHaveBeenCalledTimes(2);

        FakeRequest.last.onload?.();
        await sent;
    });

    it("takes a failed request for a network cut", async () => {
        const sent = putFile(file, REQUEST, control);
        FakeRequest.last.onerror?.();

        await expect(sent).rejects.toMatchObject({
            status: 0,
            code: "network_error",
        });
    });

    it("fails for good when the file can't be read", async () => {
        const sent = putFile(file, REQUEST, control);
        readable = false;
        FakeRequest.last.onerror?.();

        await expect(sent).rejects.toBeInstanceOf(PermanentSyncError);
    });

    it("stops the request when the upload is cancelled", async () => {
        const sent = putFile(file, REQUEST, control);
        controller.abort();

        await expect(sent).rejects.toMatchObject({ status: 0 });
        expect(FakeRequest.last.abort).toHaveBeenCalled();
    });
});
