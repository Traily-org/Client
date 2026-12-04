// Writes the label layers (symbol layers) of each Mapbox base map, with
// their filters, to src/features/map/style/mapbox-label-layers.json.
//
// The hike view narrows those filters to the labels near the walker
// (style/hike-labels.ts). They are kept in the app, not read from the style
// at run time, so this works offline, in the middle of a hike. Run again
// after changing a style in MAPBOX_STYLE_URLS (style/mapbox-style.ts):
//
//   node scripts/mapbox-label-layers.mjs
//
// Needs EXPO_PUBLIC_MAPBOX_TOKEN, from the environment or .env.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT = join(
    root,
    "src",
    "features",
    "map",
    "style",
    "mapbox-label-layers.json",
);

/** Same styles as MAPBOX_STYLE_URLS in style/mapbox-style.ts. */
const STYLES = {
    topo: "outdoors-v12",
    satellite: "satellite-streets-v12",
};

function readToken() {
    if (process.env.EXPO_PUBLIC_MAPBOX_TOKEN) {
        return process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
    }
    try {
        const env = readFileSync(join(root, ".env"), "utf8");
        return /^EXPO_PUBLIC_MAPBOX_TOKEN=(.+)$/m.exec(env)?.[1].trim();
    } catch {
        return undefined;
    }
}

const token = readToken();
if (!token) {
    console.error("EXPO_PUBLIC_MAPBOX_TOKEN is missing (environment or .env).");
    process.exit(1);
}

const layers = {};
for (const [mode, style] of Object.entries(STYLES)) {
    const response = await fetch(
        `https://api.mapbox.com/styles/v1/mapbox/${style}?access_token=${token}`,
    );
    if (!response.ok) {
        console.error(`${style}: HTTP ${response.status}`);
        process.exit(1);
    }
    const { layers: styleLayers } = await response.json();
    layers[mode] = styleLayers
        .filter((layer) => layer.type === "symbol")
        .map((layer) => ({ id: layer.id, filter: layer.filter ?? null }));
    console.log(`${style}: ${layers[mode].length} label layers`);
}

writeFileSync(
    OUTPUT,
    `${JSON.stringify({ styles: STYLES, layers }, null, 4)}\n`,
);
console.log(`Written to ${OUTPUT}. Run \`pnpm format\` before committing.`);
