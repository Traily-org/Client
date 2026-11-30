import { Atmosphere, RasterDemSource, Terrain } from "@rnmapbox/maps";

import {
    MAPBOX_ATMOSPHERE,
    MAPBOX_DEM_TILE_SIZE,
    MAPBOX_DEM_URL,
    MAPBOX_TERRAIN_EXAGGERATION,
    type MapboxProfile,
} from "../style/mapbox-style";

/**
 * The 3D terrain of a native map, with the sky and haze of the profile.
 * Remounted when the profile's elevation tiles change: a source keeps the
 * zoom range it was added with.
 */
export function MapboxTerrain({ profile }: { profile: MapboxProfile }) {
    const terrain = (
        <Terrain
            key="terrain"
            style={{ exaggeration: MAPBOX_TERRAIN_EXAGGERATION }}
        />
    );
    return (
        <RasterDemSource
            key={`dem-${profile.demMaxZoom}`}
            id="traily-dem"
            url={MAPBOX_DEM_URL}
            tileSize={MAPBOX_DEM_TILE_SIZE}
            maxZoomLevel={profile.demMaxZoom}
        >
            {profile.atmosphere
                ? [<Atmosphere key="sky" style={MAPBOX_ATMOSPHERE} />, terrain]
                : terrain}
        </RasterDemSource>
    );
}
