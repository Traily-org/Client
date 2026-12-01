import { createMockPhotoApi } from "./photo-api-mock";

describe("createMockPhotoApi", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it("answers a daisy after 300 ms without uploading anything", async () => {
        const put = jest.fn(async () => 200);
        let settled = false;
        const result = createMockPhotoApi()
            .send("image/jpeg", 1234, put)
            .finally(() => {
                settled = true;
            });

        await jest.advanceTimersByTimeAsync(299);
        expect(settled).toBe(false);
        await jest.advanceTimersByTimeAsync(1);

        await expect(result).resolves.toEqual({
            species: "Bellis perennis",
            common_name: "Pâquerette",
            confidence: 0.91,
            abstained: false,
            abstain_reason: null,
            alternatives: [],
        });
        expect(put).not.toHaveBeenCalled();
    });
});
