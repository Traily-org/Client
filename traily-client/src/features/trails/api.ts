import type { ApiClient } from "@/lib/api/client";

import { sketchFromRoute } from "./services/route-geometry";
import type { LngLat, TrailDifficulty, TrailRoute } from "./types";

// Trails as the API returns them (GET /trails/{id}, GET /trails?user_id=):
// same field names and units as the backend's OpenAPI spec. The search and
// nearby endpoints do not exist yet (TRA-82), so the app still reads the mock
// trails-service; these mappers are what it switches to.

/** GeoJSON LineString: `[longitude, latitude]` pairs, altitude ignored. */
export interface LineStringDto {
    type: "LineString";
    coordinates: number[][];
}

export interface TrailDto {
    id: string;
    /** Null once the creator deleted their account. */
    user_id: string | null;
    name: string;
    description: string | null;
    difficulty: TrailDifficulty;
    distance_meters: number;
    elevation_gain_meters: number;
    elevation_loss_meters: number;
    estimated_duration_seconds: number | null;
    path: LineStringDto;
    is_official: boolean;
    is_published: boolean;
    created_at: string;
    updated_at: string;
}

/** What the app shows of a trail and can get from the API today. */
export interface ApiTrail extends TrailRoute {
    description: string | null;
    creatorId: string | null;
    distanceKm: number;
    elevationGainM: number;
    durationMin: number | null;
    sketch: [number, number][];
    isPublished: boolean;
}

export function routeFromPath(path: LineStringDto): LngLat[] {
    return path.coordinates.map(([lng, lat]): LngLat => [lng, lat]);
}

export function mapTrail(dto: TrailDto): ApiTrail {
    const route = routeFromPath(dto.path);
    return {
        id: dto.id,
        name: dto.name,
        difficulty: dto.difficulty,
        route,
        description: dto.description,
        creatorId: dto.user_id,
        distanceKm: dto.distance_meters / 1000,
        elevationGainM: Math.round(dto.elevation_gain_meters),
        durationMin:
            dto.estimated_duration_seconds === null
                ? null
                : Math.round(dto.estimated_duration_seconds / 60),
        sketch: sketchFromRoute(route),
        isPublished: dto.is_published,
    };
}

export interface TrailsApi {
    get(id: string): Promise<ApiTrail>;
    /** Trails saved by a user, most recent first; drafts only for their owner. */
    listByUser(userId: string): Promise<ApiTrail[]>;
}

export function createTrailsApi(client: ApiClient): TrailsApi {
    return {
        async get(id) {
            return mapTrail(
                await client.request<TrailDto>(
                    `/trails/${encodeURIComponent(id)}`,
                ),
            );
        },
        async listByUser(userId) {
            const dtos = await client.request<TrailDto[]>(
                `/trails?user_id=${encodeURIComponent(userId)}`,
            );
            return dtos.map(mapTrail);
        },
    };
}
