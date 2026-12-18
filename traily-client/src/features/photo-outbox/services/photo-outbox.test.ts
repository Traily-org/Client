import { File } from "expo-file-system";

import { ApiError } from "@/lib/api/client";
import { PermanentSyncError } from "@/lib/sync";

import { addPhoto, listPendingPhotos, pickTestPhotos } from "./photo-outbox";

const mockUpload = jest.fn();
const mockOpen = jest.fn();

// The phone's files, in memory: folder path → file name → size.
jest.mock("expo-file-system", () => {
    const folders = new Map<string, Map<string, number>>();

    class MockDirectory {
        uri: string;
        constructor(...parts: (string | MockDirectory)[]) {
            this.uri = parts
                .map((part) => (typeof part === "string" ? part : part.uri))
                .join("/");
        }
        get exists() {
            return folders.has(this.uri);
        }
        create() {
            folders.set(this.uri, new Map());
        }
        list() {
            const files = folders.get(this.uri) ?? new Map();
            return [
                // A folder in the outbox isn't a photo.
                new MockDirectory(this.uri, "nested"),
                ...[...files.keys()].map(
                    (name) => new MockFile(new MockDirectory(this.uri), name),
                ),
            ];
        }
    }

    class MockFile {
        folder: string;
        name: string;
        static pickFileAsync = jest.fn();
        constructor(folder: MockDirectory | string, name: string) {
            this.folder = typeof folder === "string" ? folder : folder.uri;
            this.name = name;
        }
        get uri() {
            return `${this.folder}/${this.name}`;
        }
        get extension() {
            const dot = this.name.lastIndexOf(".");
            return dot === -1 ? "" : this.name.slice(dot);
        }
        get size() {
            return folders.get(this.folder)?.get(this.name) ?? 0;
        }
        copySync(to: MockFile) {
            folders.get(to.folder)!.set(to.name, this.size);
        }
        moveSync(to: MockFile) {
            this.copySync(to);
            folders.get(this.folder)!.delete(this.name);
        }
        upload(...args: unknown[]) {
            return mockUpload(...args);
        }
        open() {
            return mockOpen();
        }
    }

    return {
        Directory: MockDirectory,
        File: MockFile,
        Paths: { document: "documents", cache: "caches" },
        UploadType: { BINARY_CONTENT: 0 },
        mockFolders: folders,
    };
});
jest.mock("./photo-file", () => ({
    ...jest.requireActual("./photo-file"),
    // Predictable names in the outbox.
    createPhotoId: jest.fn(() => `photo-${++mockPhotoCount}`),
}));
let mockPhotoCount = 0;

const { mockFolders: folders } = jest.requireMock<{
    mockFolders: Map<string, Map<string, number>>;
}>("expo-file-system");

const { pickFileAsync } = File as unknown as { pickFileAsync: jest.Mock };

/** A photo of `size` bytes in the picker's folder. */
function pickedPhoto(name: string, size: number): File {
    if (!folders.has("picker")) folders.set("picker", new Map());
    folders.get("picker")!.set(name, size);
    return new File("picker" as never, name);
}

function names(): string[] {
    return listPendingPhotos().map((photo) => photo.name);
}

beforeEach(() => {
    folders.clear();
    mockPhotoCount = 0;
    pickFileAsync.mockReset();
});

describe("photo outbox", () => {
    it("starts empty", () => {
        expect(listPendingPhotos()).toEqual([]);
    });

    it("keeps a copy of each photo added, under a new name", () => {
        expect(addPhoto(pickedPhoto("IMG_1.png", 10))).toBe("photo-1.png");
        addPhoto(pickedPhoto("no-extension", 20));

        expect(names()).toEqual(["photo-1.png", "photo-2.jpg"]);
        expect(listPendingPhotos()[0].sizeBytes).toBe(10);
        // The picked photo stays where it was.
        expect(folders.get("picker")!.has("IMG_1.png")).toBe(true);
    });

    it("adds the photos picked on the device", async () => {
        pickFileAsync.mockResolvedValue({
            canceled: false,
            result: [pickedPhoto("a.jpg", 1), pickedPhoto("b.jpg", 2)],
        });

        await expect(pickTestPhotos()).resolves.toEqual([
            "photo-1.jpg",
            "photo-2.jpg",
        ]);
        expect(pickFileAsync).toHaveBeenCalledWith({
            multipleFiles: true,
            mimeTypes: ["image/*"],
        });
        expect(listPendingPhotos()).toHaveLength(2);
    });

    it("adds nothing when the picker is closed", async () => {
        pickFileAsync.mockResolvedValue({ canceled: true, result: null });

        await expect(pickTestPhotos()).resolves.toEqual([]);
        expect(listPendingPhotos()).toEqual([]);
    });

    it("moves a sent photo out of the outbox, to show it", () => {
        addPhoto(pickedPhoto("a.jpg", 1234));

        const uri = listPendingPhotos()[0].markSent();

        expect(uri).toBe("caches/photo-outbox-sent/photo-1.jpg");
        expect(listPendingPhotos()).toEqual([]);
        expect(
            folders.get("caches/photo-outbox-sent")!.get("photo-1.jpg"),
        ).toBe(1234);
    });
});

/** An error as the native module throws it. */
function nativeError(code: string) {
    return Object.assign(new Error("native"), { code });
}

describe("upload of an outbox photo", () => {
    const close = jest.fn();
    const request = {
        method: "PUT",
        url: "https://storage.test/a",
        headers: { "Content-Type": "image/jpeg" },
    };
    const control = {
        signal: new AbortController().signal,
        onProgress: () => {},
    };

    function upload(): Promise<unknown> {
        const [photo] = listPendingPhotos();
        return photo.upload(request, control);
    }

    beforeEach(() => {
        addPhoto(pickedPhoto("a.jpg", 1_000));
        close.mockReset();
        mockUpload.mockReset();
        mockOpen.mockReset();
        mockOpen.mockReturnValue({ readBytes: () => new Uint8Array(1), close });
    });

    it("sends the file with the presigned request", async () => {
        mockUpload.mockResolvedValue({ status: 200 });

        await expect(upload()).resolves.toBe(200);
        expect(mockUpload).toHaveBeenCalledWith(request.url, {
            httpMethod: "PUT",
            headers: request.headers,
            uploadType: 0,
            signal: control.signal,
            onProgress: control.onProgress,
        });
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
