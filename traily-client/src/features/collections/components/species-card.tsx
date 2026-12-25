import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/icon";
import { useThemeColors } from "@/hooks/use-theme-colors";

import type { CollectionEntry, EntryStatus, SpeciesRarity } from "../types";
import { CATEGORY, type CollectionKind } from "./collection-kinds";

const STATUS_LABEL: Record<EntryStatus, string> = {
    found: "découverte",
    pending: "en attente de validation",
    locked: "à découvrir",
};

const RARITY_LABEL: Record<SpeciesRarity, string> = {
    common: "Commune",
    uncommon: "Peu commune",
    rare: "Rare",
    legendary: "Légendaire",
};

interface SpeciesCardProps {
    entry: CollectionEntry;
    color: CollectionKind["color"];
    onOpen: (speciesId: string) => void;
}

/**
 * Species in the grid of a collection. Locked, only its outline and its name
 * show, and it doesn't open.
 */
export function SpeciesCard({ entry, color, onOpen }: SpeciesCardProps) {
    const colors = useThemeColors();
    const { status, commonName, rarity, imageUrl } = entry;
    const locked = status === "locked";
    const category = CATEGORY[entry.category];

    return (
        <Pressable
            disabled={locked}
            onPress={() => onOpen(entry.id)}
            accessibilityRole="button"
            accessibilityLabel={`${commonName}, ${RARITY_LABEL[rarity].toLowerCase()}, ${STATUS_LABEL[status]}`}
            aria-disabled={locked}
            style={[
                styles.card,
                {
                    backgroundColor: colors.surface,
                    borderColor:
                        status === "found" ? colors[color] : colors.separator,
                },
            ]}
        >
            <View
                style={[
                    styles.picture,
                    { backgroundColor: colors.placeholder },
                ]}
            >
                {!locked && imageUrl ? (
                    <Image
                        source={imageUrl}
                        contentFit="cover"
                        style={StyleSheet.absoluteFill}
                        accessible={false}
                    />
                ) : (
                    <Icon
                        ios={category.ios}
                        material={category.material}
                        size={32}
                        color={
                            locked ? colors["foreground-muted"] : colors[color]
                        }
                    />
                )}
            </View>
            <View style={styles.text}>
                <Text
                    numberOfLines={2}
                    className={`text-sm font-semibold ${
                        locked ? "text-foreground-muted" : "text-foreground"
                    }`}
                >
                    {commonName}
                </Text>
                <Text
                    numberOfLines={1}
                    className={`text-xs ${
                        status === "pending"
                            ? "text-warning"
                            : "text-foreground-muted"
                    }`}
                >
                    {status === "pending" ? "En attente" : RARITY_LABEL[rarity]}
                </Text>
            </View>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    card: { flex: 1, borderWidth: 1.5, borderRadius: 16, overflow: "hidden" },
    picture: {
        aspectRatio: 1,
        alignItems: "center",
        justifyContent: "center",
    },
    text: { padding: 8, gap: 2 },
});
