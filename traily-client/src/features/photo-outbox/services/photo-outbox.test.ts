import { ApiError } from "@/lib/api/client";
import { PermanentSyncError } from "@/lib/sync";

import { listPendingPhotos } from "./photo-outbox";

const mockUpload = jest.fn();
const mockOpen = jest.fn();

jest.mock("expo-file-system", () => {
    class File {
        name = "a.jpg";
        size = 1_000;
        upload = mockUpload;
        open = mockOpen;
    }
    class Directory {
        exists = true;
        list = () => [new File()];
    }
    return {
        File,
        Directory,
        Paths: { document: "document", cache: "cache" },
        UploadType: { BINARY_CONTENT: 0 },
    };
});

/** An error as the native module throws it. */
function nativeError(code: string) {
    return Object.assign(new Error("native"), { code });
}

function upload(): Promise<unknown> {
    const [photo] = listPendingPhotos();
    return photo.upload(
        { method: "PUT", url: "https://storage.test/a", headers: {} },
        { signal: new AbortController().signal, onProgress: () => {} },
    );
}

describe("upload of an outbox photo", () => {
    const close = jest.fn();

    beforeEach(() => {
        close.mockReset();
        mockUpload.mockReset();
        mockOpen.mockReset();
        mockOpen.mockReturnValue({ readBytes: () => new Uint8Array(1), close });
    });

    it("returns the status of the storage", async () => {
        mockUpload.mockResolvedValue({ status: 200 });

        await expect(upload()).resolves.toBe(200);
    });

    it("takes a failed request for a network cut", async () => {
        mockUpload.mockRejectedValue(nativeError("ERR_UNABLE_TO_UPLOAD"));
        const failure = await upload().catch((error: unknown) => error);

        expect(failure).toBeInstanceOf(ApiError);
        expect(failure).toMatchObject({ status: 0, code: "network_error" });
        expect(close).toHaveBeenCalled();
    });

    it("fails for good when the file can't be read", async () => {
        // The native module gives the same code as for a cut.
        mockUpload.mockRejectedValue(nativeError("ERR_UNABLE_TO_UPLOAD"));
        mockOpen.mockImplementation(() => {
            throw new Error("no such file");
        });

        await expect(upload()).rejects.toBeInstanceOf(PermanentSyncError);
    });

    it("leaves any other error as it is", async () => {
        const error = nativeError("ERR_INVALID_URL");
        mockUpload.mockRejectedValue(error);

        await expect(upload()).rejects.toBe(error);
    });
});
