import { ApiError } from "@/lib/api/client";

import { mapTrail, type TrailDto, type TrailsApi } from "./api";
import {
    getRecommendedTrails,
    getTrailDetails,
} from "./services/trails-service";

// shortcut: serves the mock trails of trails-service in the API's shape,
// until the screens read the trails endpoints (search and nearby: TRA-82).
const MOCK_DATE = "2026-11-30T00:00:00Z";

/** A mock trail as `GET /trails/{id}` would return it. */
export function mockTrailDto(id: string): TrailDto | undefined {
    const trail = getTrailDetails(id);
    if (!trail) return undefined;
    return {
        id: trail.id,
        user_id: trail.creator.id,
        name: trail.name,
        description: trail.description,
        difficulty: trail.difficulty,
        distance_meters: trail.distanceKm * 1000,
        elevation_gain_meters: trail.elevationGainM,
        elevation_loss_meters: trail.elevationGainM,
        estimated_duration_seconds:
            trail.durationMin === null ? null : trail.durationMin * 60,
        path: { type: "LineString", coordinates: trail.route },
        is_official: false,
        is_published: true,
        created_at: MOCK_DATE,
        updated_at: MOCK_DATE,
    };
}

export function createMockTrailsApi(): TrailsApi {
    return {
        async get(id) {
            const dto = mockTrailDto(id);
            if (!dto) throw new ApiError(404, "NOT_FOUND", "trail not found");
            return mapTrail(dto);
        },
        async listByUser(userId) {
            return getRecommendedTrails()
                .map(({ id }) => mockTrailDto(id))
                .filter(
                    (dto): dto is TrailDto =>
                        dto !== undefined && dto.user_id === userId,
                )
                .map(mapTrail);
        },
    };
}
