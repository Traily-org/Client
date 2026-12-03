import type { ColorValue } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import type { TrailDifficulty } from "../types";

interface GlyphProps {
    size: number;
    color: ColorValue;
}

// Line icons drawn in a 24-point box, with the same round stroke.
const LINE = {
    fill: "none",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
} as const;

/** Distance: a winding route from its start to its end. */
export function DistanceGlyph({ size, color }: GlyphProps) {
    return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
            <Circle cx={6} cy={18} r={2.2} stroke={color} {...LINE} />
            <Circle cx={18} cy={4} r={2.2} stroke={color} {...LINE} />
            <Path
                d="M8.2 18H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.8"
                stroke={color}
                {...LINE}
            />
        </Svg>
    );
}

/** Elevation gain: a climbing line with an arrow. */
export function ElevationGlyph({ size, color }: GlyphProps) {
    return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
            <Path d="M3 18l6-6 4 4 8-8" stroke={color} {...LINE} />
            <Path d="M15 8h6v6" stroke={color} {...LINE} />
        </Svg>
    );
}

/** Duration: a clock. */
export function DurationGlyph({ size, color }: GlyphProps) {
    return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
            <Circle cx={12} cy={12} r={9} stroke={color} {...LINE} />
            <Path d="M12 7v5l3.5 2" stroke={color} {...LINE} />
        </Svg>
    );
}

// One shape per difficulty, as on ski slopes, so that it reads without its
// color: circle, square, diamond, two diamonds.
const DIFFICULTY_SHAPES: Record<TrailDifficulty, string> = {
    easy: "M12 5a7 7 0 1 1 0 14a7 7 0 1 1 0-14z",
    moderate:
        "M7 5.5h10a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 17V7A1.5 1.5 0 0 1 7 5.5z",
    hard: "M12 3.5L20.5 12L12 20.5L3.5 12z",
    expert: "M6.75 5.5L12 12L6.75 18.5L1.5 12zM17.25 5.5L22.5 12L17.25 18.5L12 12z",
};

/** Difficulty: its shape, filled with `color`. */
export function DifficultyGlyph({
    difficulty,
    size,
    color,
}: GlyphProps & { difficulty: TrailDifficulty }) {
    return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
            <Path d={DIFFICULTY_SHAPES[difficulty]} fill={color} />
        </Svg>
    );
}
