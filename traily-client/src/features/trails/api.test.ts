import { describe, expect, it } from "vitest";

import type { ApiClient } from "@/lib/api/client";

import { createTrailsApi, mapTrail, type TrailDto } from "./api";

const dto: TrailDto = {
    id: "t-1",
    user_id: "u-1",
    name: "Tour du Semnoz",
    description: null,
    difficulty: "moderate",
    distance_meters: 11240,
    elevation_gain_meters: 619.6,
    elevation_loss_meters: 620,
    estimated_duration_seconds: 14_430,
    path: {
        type: "LineString",
        coordinates: [
            [6.03, 45.75, 1200],
            [6.04, 45.76, 1350],
            [6.05, 45.77, 1690],
        ],
    },
    is_official: false,
    is_published: true,
    created_at: "2026-11-30T10:00:00Z",
    updated_at: "2026-11-30T10:00:00Z",
};

describe("mapTrail", () => {
    it("converts the API units to the app's", () => {
        const trail = mapTrail(dto);
        expect(trail).toMatchObject({
            id: "t-1",
            name: "Tour du Semnoz",
            difficulty: "moderate",
            creatorId: "u-1",
            distanceKm: 11.24,
            elevationGainM: 620,
            durationMin: 241,
            isPublished: true,
        });
    });

    it("drops the altitude from the route", () => {
        expect(mapTrail(dto).route).toEqual([
            [6.03, 45.75],
            [6.04, 45.76],
            [6.05, 45.77],
        ]);
    });

    it("keeps a missing duration and creator as null", () => {
        const trail = mapTrail({
            ...dto,
            estimated_duration_seconds: null,
            user_id: null,
        });
        expect(trail.durationMin).toBeNull();
        expect(trail.creatorId).toBeNull();
    });

    it("draws the sketch from the route, in a 0-1 box, y down", () => {
        const { sketch } = mapTrail(dto);
        expect(sketch[0][1]).toBe(1); // southmost start at the bottom
        expect(sketch.at(-1)?.[1]).toBe(0); // northmost end at the top
        for (const [x, y] of sketch) {
            expect(x).toBeGreaterThanOrEqual(0);
            expect(x).toBeLessThanOrEqual(1);
            expect(y).toBeGreaterThanOrEqual(0);
            expect(y).toBeLessThanOrEqual(1);
        }
    });

    it("keeps at most 24 sketch points, with both ends", () => {
        const coordinates = Array.from({ length: 500 }, (_, i) => [
            6 + i / 1000,
            45 + Math.sin(i / 50) / 100,
        ]);
        const { sketch } = mapTrail({
            ...dto,
            path: { type: "LineString", coordinates },
        });
        expect(sketch.length).toBeLessThanOrEqual(24);
        expect(sketch[0][0]).toBe(0);
        expect(sketch.at(-1)?.[0]).toBe(1);
    });
});

describe("createTrailsApi", () => {
    function fakeClient(response: unknown) {
        const paths: string[] = [];
        const client: ApiClient = {
            async request<T>(path: string) {
                paths.push(path);
                return response as T;
            },
        };
        return { client, paths };
    }

    it("gets one trail", async () => {
        const { client, paths } = fakeClient(dto);
        const trail = await createTrailsApi(client).get("t-1");
        expect(paths).toEqual(["/trails/t-1"]);
        expect(trail.distanceKm).toBe(11.24);
    });

    it("lists the trails of a user", async () => {
        const { client, paths } = fakeClient([dto, dto]);
        const trails = await createTrailsApi(client).listByUser("u 1");
        expect(paths).toEqual(["/trails?user_id=u%201"]);
        expect(trails).toHaveLength(2);
    });
});
