import { act, renderHook } from "@testing-library/react-native";

import { useFavoriteTrail } from "./use-favorite-trail";

describe("useFavoriteTrail", () => {
    it("toggles the trail and re-renders with the shared favorites", () => {
        const { result } = renderHook(() => useFavoriteTrail("parmelan"));
        const other = renderHook(() => useFavoriteTrail("parmelan"));
        expect(result.current.isFavorite).toBe(false);

        act(() => result.current.toggleFavorite());
        expect(result.current.isFavorite).toBe(true);
        expect(other.result.current.isFavorite).toBe(true);

        act(() => result.current.toggleFavorite());
        expect(other.result.current.isFavorite).toBe(false);
    });
});
