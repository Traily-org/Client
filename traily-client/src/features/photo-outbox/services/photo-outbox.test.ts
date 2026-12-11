import { File } from "expo-file-system";

import { type PhotoUpload, sendPhoto } from "./photo-api";
import {
    addPhoto,
    listPendingPhotos,
    pickTestPhotos,
    sendPendingPhotos,
} from "./photo-outbox";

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
        static uploadAs = jest.fn();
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
        upload(url: string, options: unknown) {
            return MockFile.uploadAs(this.uri, url, options);
        }
        moveSync(to: MockFile) {
            this.copySync(to);
            folders.get(this.folder)!.delete(this.name);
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
jest.mock("./photo-api", () => ({ sendPhoto: jest.fn() }));
jest.mock("./send-pending", () => ({
    ...jest.requireActual("./send-pending"),
    // Predictable names in the outbox.
    createPhotoId: jest.fn(() => `photo-${++mockPhotoCount}`),
}));
let mockPhotoCount = 0;

// eslint-disable-next-line @typescript-eslint/no-require-imports
const folders: Map<string, Map<string, number>> = require("expo-file-system")
    .mockFolders;

const { pickFileAsync, uploadAs } = File as unknown as {
    pickFileAsync: jest.Mock;
    uploadAs: jest.Mock;
};

/** A photo of `size` bytes in the picker's folder. */
function pickedPhoto(name: string, size: number): File {
    if (!folders.has("picker")) folders.set("picker", new Map());
    folders.get("picker")!.set(name, size);
    return new File("picker" as never, name);
}

function names(files: File[]): string[] {
    return files.map((file) => file.name);
}

describe("photo outbox", () => {
    beforeEach(() => {
        folders.clear();
        mockPhotoCount = 0;
        jest.clearAllMocks();
    });

    it("starts empty", () => {
        expect(listPendingPhotos()).toEqual([]);
    });

    it("keeps a copy of each photo added, under a new name", () => {
        const photo = pickedPhoto("IMG_1.png", 10);

        addPhoto(photo);
        addPhoto(pickedPhoto("no-extension", 20));

        expect(names(listPendingPhotos())).toEqual([
            "photo-1.png",
            "photo-2.jpg",
        ]);
        // The picked photo stays where it was.
        expect(folders.get("picker")!.has("IMG_1.png")).toBe(true);
    });

    it("queues the photos picked on the device", async () => {
        pickFileAsync.mockResolvedValue({
            canceled: false,
            result: [pickedPhoto("a.jpg", 1), pickedPhoto("b.jpg", 2)],
        });

        await expect(pickTestPhotos()).resolves.toBe(2);

        expect(pickFileAsync).toHaveBeenCalledWith({
            multipleFiles: true,
            mimeTypes: ["image/*"],
        });
        expect(listPendingPhotos()).toHaveLength(2);
    });

    it("queues nothing when the picker is closed", async () => {
        pickFileAsync.mockResolvedValue({ canceled: true, result: null });

        await expect(pickTestPhotos()).resolves.toBe(0);
        expect(listPendingPhotos()).toEqual([]);
    });

    it("uploads each photo, then moves it out of the outbox to show it", async () => {
        addPhoto(pickedPhoto("a.jpg", 1234));
        const upload: PhotoUpload = {
            method: "PUT",
            url: "https://storage.example.com/p1",
            headers: { "Content-Type": "image/jpeg" },
        };
        const identification = {
            species: "Gentiana lutea",
            common_name: null,
            confidence: 0.9,
            abstained: false,
            abstain_reason: null,
            alternatives: [],
        };
        uploadAs.mockResolvedValue({ status: 201 });
        let status: number | undefined;
        (sendPhoto as jest.Mock).mockImplementation(
            async (contentType, size, put) => {
                expect(contentType).toBe("image/jpeg");
                expect(size).toBe(1234);
                status = await put(upload);
                return identification;
            },
        );

        const report = await sendPendingPhotos();

        expect(status).toBe(201);
        expect(uploadAs).toHaveBeenCalledWith(
            "documents/photo-outbox/photo-1.jpg",
            upload.url,
            {
                httpMethod: "PUT",
                headers: upload.headers,
                uploadType: 0,
            },
        );
        expect(report).toEqual({
            sent: 1,
            failed: 0,
            results: [
                {
                    photoUri: "caches/photo-outbox-sent/photo-1.jpg",
                    identification,
                },
            ],
        });
        expect(listPendingPhotos()).toEqual([]);
        expect(folders.get("caches/photo-outbox-sent")!.get("photo-1.jpg")).toBe(
            1234,
        );
    });

    it("keeps a photo that failed to send", async () => {
        addPhoto(pickedPhoto("a.jpg", 1));
        (sendPhoto as jest.Mock).mockRejectedValue(new Error("offline"));

        const report = await sendPendingPhotos();

        expect(report).toMatchObject({ sent: 0, failed: 1, results: [] });
        expect(names(listPendingPhotos())).toEqual(["photo-1.jpg"]);
    });
});
