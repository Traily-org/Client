import { renderHook } from "@testing-library/react-native";

import { useTrailSearch } from "./use-trail-search";

describe("useTrailSearch", () => {
    it("recommends trails while the query is blank", () => {
        const { result } = renderHook(() => useTrailSearch("   "));
        expect(result.current.isSearching).toBe(false);
        expect(result.current.trails).toHaveLength(7);
    });

    it("searches once the user types", () => {
        const { result } = renderHook(() => useTrailSearch("angon"));
        expect(result.current.isSearching).toBe(true);
        expect(result.current.trails.map((trail) => trail.id)).toEqual([
            "cascade-angon",
        ]);
    });
});
