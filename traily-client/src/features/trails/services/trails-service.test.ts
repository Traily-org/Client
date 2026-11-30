import {
    getTrailDetails,
    getTrailRoute,
    getRecommendedTrails,
    getTrailsInArea,
    searchTrails,
} from "./trails-service";

describe("getTrailRoute", () => {
    it("gives the map what it draws, wherever the trail is", () => {
        const trail = getTrailRoute("lac-de-la-thuile");
        const details = getTrailDetails("lac-de-la-thuile");
        expect(trail?.route).toBe(details?.route);
        expect(trail?.difficulty).toBe(details?.difficulty);
        expect(trail?.name).toBe(details?.name);
    });

    it("is undefined for an unknown trail", () => {
        expect(getTrailRoute("nowhere")).toBeUndefined();
    });
});

describe("getTrailsInArea", () => {
    it("finds the trails whose route crosses the area", () => {
        // Around Talloires, on the eastern shore of the lake.
        const ids = getTrailsInArea([6.19, 45.81, 6.21, 45.84]).map(
            (trail) => trail.id,
        );
        expect(ids).toContain("roc-de-chere");
        expect(ids).toContain("cascade-angon");
        expect(ids).not.toContain("lac-de-la-thuile");
    });

    it("returns the same route as the trail sheet", () => {
        const [trail] = getTrailsInArea([6.2, 45.82, 6.2, 45.822]);
        expect(trail.route).toBe(getTrailDetails(trail.id)?.route);
    });

    it("gives each trail its difficulty, for its color", () => {
        const [trail] = getTrailsInArea([6.2, 45.82, 6.2, 45.822]);
        expect(trail.difficulty).toBe(getTrailDetails(trail.id)?.difficulty);
    });

    it("finds nothing far from every trail", () => {
        expect(getTrailsInArea([2.2, 48.8, 2.4, 48.9])).toEqual([]);
    });
});

describe("searchTrails", () => {
    const ids = (query: string) => searchTrails(query).map((trail) => trail.id);

    it("matches names and locations regardless of case, accents and spaces", () => {
        expect(ids("CHERE")).toEqual(["roc-de-chere"]);
        expect(ids("talloires")).toEqual(["roc-de-chere", "cascade-angon"]);
        expect(ids("  semnoz  ")).toEqual(["semnoz"]);
    });

    it("finds nothing for an unknown place", () => {
        expect(ids("chamonix")).toEqual([]);
    });

    it("recommends every trail", () => {
        expect(getRecommendedTrails()).toHaveLength(7);
    });
});
