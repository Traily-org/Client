import { Atmosphere, RasterDemSource, Terrain } from "@rnmapbox/maps";

import {
    MAPBOX_ATMOSPHERE,
    MAPBOX_DEM_MAX_ZOOM,
    MAPBOX_DEM_TILE_SIZE,
    MAPBOX_DEM_URL,
    MAPBOX_TERRAIN_EXAGGERATION,
} from "../style/mapbox-style";

/** The 3D terrain of a native map, with sky and haze on the horizon. */
export function MapboxTerrain() {
    return (
        <RasterDemSource
            id="traily-dem"
            url={MAPBOX_DEM_URL}
            tileSize={MAPBOX_DEM_TILE_SIZE}
            maxZoomLevel={MAPBOX_DEM_MAX_ZOOM}
        >
            <Atmosphere style={MAPBOX_ATMOSPHERE} />
            <Terrain style={{ exaggeration: MAPBOX_TERRAIN_EXAGGERATION }} />
        </RasterDemSource>
    );
}
