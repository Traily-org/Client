import type { ComponentProps } from "react";

import type { Icon } from "@/components/icon";
import type { ThemeColorRole } from "@/constants/theme-colors";

import type { SpeciesCategory } from "../types";

type IconProps = ComponentProps<typeof Icon>;

/** What sets a collection apart from another: its species and its look. */
export interface CollectionKind {
    title: string;
    categories: readonly SpeciesCategory[];
    /** Color of its progress and of its found species. */
    color: ThemeColorRole;
}

/** Fauna and insects (3.2). */
export const BESTIARY: CollectionKind = {
    title: "Bestiaire",
    categories: ["fauna", "insect"],
    color: "accent",
};

export const CATEGORY: Record<
    SpeciesCategory,
    { label: string; ios: IconProps["ios"]; material: IconProps["material"] }
> = {
    flora: { label: "Flore", ios: "leaf.fill", material: "eco" },
    fauna: { label: "Faune", ios: "pawprint.fill", material: "pets" },
    insect: { label: "Insectes", ios: "ladybug.fill", material: "bug_report" },
};
