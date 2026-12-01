import { createMockTrailsApi, mockTrailDto } from "./mock";

describe("createMockTrailsApi", () => {
    const api = createMockTrailsApi();

    it("serves a mock trail through mapTrail", async () => {
        const trail = await api.get("semnoz");
        expect(trail).toMatchObject({
            id: "semnoz",
            name: "Tour du Semnoz par le Crêt de Châtillon",
            difficulty: "moderate",
            distanceKm: 11.2,
            elevationGainM: 620,
            durationMin: 240,
            creatorId: "camille-rey",
            isPublished: true,
        });
        expect(trail.route.length).toBeGreaterThan(1);
    });

    it("lists the trails of a creator", async () => {
        const trails = await api.listByUser("hugo-martin");
        expect(trails.map((trail) => trail.id)).toEqual([
            "mont-veyrier",
            "dents-de-lanfon",
        ]);
    });

    it("lists nothing for an unknown user", async () => {
        await expect(api.listByUser("nobody")).resolves.toEqual([]);
    });

    it("answers NOT_FOUND for an unknown trail", async () => {
        await expect(api.get("nowhere")).rejects.toMatchObject({
            status: 404,
            code: "NOT_FOUND",
        });
    });
});

describe("mockTrailDto", () => {
    it("uses the API's units and GeoJSON order", () => {
        const dto = mockTrailDto("semnoz");
        expect(dto).toMatchObject({
            distance_meters: 11_200,
            elevation_gain_meters: 620,
            estimated_duration_seconds: 14_400,
            user_id: "camille-rey",
            path: { type: "LineString" },
        });
        expect(dto?.path.coordinates[0]).toEqual([6.03, 45.75]);
    });

    it("is undefined for an unknown trail", () => {
        expect(mockTrailDto("nowhere")).toBeUndefined();
    });
});
