import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import {
    ActivityIndicator,
    FlatList,
    Pressable,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useThemeColors } from "@/hooks/use-theme-colors";

import { useCollection } from "../hooks/use-collection";
import {
    type CollectionSort,
    type CollectionView,
    getProgress,
    type StatusFilter,
    viewCollection,
} from "../services/collection";
import type { CollectionEntry } from "../types";
import { ChipGroup } from "./chip-group";
import { CATEGORY, type CollectionKind } from "./collection-kinds";
import { SpeciesCard } from "./species-card";

const COLUMNS = 3;
const GAP = 10;

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
    { value: "all", label: "Toutes" },
    { value: "found", label: "Découvertes" },
    { value: "pending", label: "En attente" },
    { value: "locked", label: "À découvrir" },
];

const SORT_OPTIONS: { value: CollectionSort; label: string }[] = [
    { value: "name", label: "Nom" },
    { value: "recent", label: "Récentes" },
    { value: "rarity", label: "Rareté" },
];

/**
 * A hiker's collection, "Pokédex" style: how much of the reference list is
 * found, then every species in a grid, found or still locked.
 */
export function CollectionScreen({ kind }: { kind: CollectionKind }) {
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const colors = useThemeColors();
    const { entries, failed, refreshing, refresh } = useCollection(
        kind.categories,
    );
    const [view, setView] = useState<CollectionView>({
        category: "all",
        status: "all",
        sort: "name",
    });

    const title = <Stack.Screen options={{ title: kind.title }} />;

    if (entries === null) {
        return (
            <View className="flex-1 items-center justify-center gap-4 bg-screen p-6">
                {title}
                {failed && !refreshing ? (
                    <>
                        <Text className="text-center text-base text-foreground">
                            Impossible de charger ta collection. Vérifie ta
                            connexion.
                        </Text>
                        <Pressable
                            accessibilityRole="button"
                            onPress={refresh}
                            className="rounded-xl bg-accent px-4 py-3"
                        >
                            <Text className="font-semibold text-on-accent">
                                Réessayer
                            </Text>
                        </Pressable>
                    </>
                ) : (
                    <ActivityIndicator
                        accessibilityLabel="Chargement de la collection"
                        color={colors[kind.color]}
                    />
                )}
            </View>
        );
    }

    const categoryOptions = [
        { value: "all" as const, label: "Tout" },
        ...kind.categories.map((value) => ({
            value,
            label: CATEGORY[value].label,
        })),
    ];

    return (
        <View className="flex-1 bg-screen">
            {title}
            <FlatList
                data={viewCollection(entries, view)}
                keyExtractor={(entry) => entry.id}
                numColumns={COLUMNS}
                renderItem={({ item }) => (
                    <View style={styles.cell}>
                        <SpeciesCard
                            entry={item}
                            color={kind.color}
                            onOpen={(speciesId) =>
                                router.push({
                                    pathname: "/species/[speciesId]",
                                    params: { speciesId },
                                })
                            }
                        />
                    </View>
                )}
                columnWrapperStyle={styles.row}
                contentContainerStyle={[
                    styles.content,
                    { paddingBottom: insets.bottom + 24 },
                ]}
                refreshing={refreshing}
                onRefresh={refresh}
                ListHeaderComponent={
                    <View className="gap-3 pb-1">
                        <Progress entries={entries} color={kind.color} />
                        {failed && (
                            <Text
                                accessibilityRole="alert"
                                className="text-sm text-warning"
                            >
                                Mise à jour impossible pour le moment.
                            </Text>
                        )}
                        {kind.categories.length > 1 && (
                            <ChipGroup
                                label="Catégorie"
                                options={categoryOptions}
                                value={view.category}
                                onChange={(category) =>
                                    setView({ ...view, category })
                                }
                            />
                        )}
                        <ChipGroup
                            label="Statut"
                            options={STATUS_OPTIONS}
                            value={view.status}
                            onChange={(status) => setView({ ...view, status })}
                        />
                        <View className="flex-row items-center gap-3">
                            <Text className="text-sm text-foreground-muted">
                                Trier par
                            </Text>
                            <ChipGroup
                                label="Trier par"
                                options={SORT_OPTIONS}
                                value={view.sort}
                                onChange={(sort) => setView({ ...view, sort })}
                            />
                        </View>
                    </View>
                }
                ListEmptyComponent={
                    <Text className="mt-6 text-center text-base text-foreground-muted">
                        {entries.length === 0
                            ? "Aucune espèce dans le référentiel pour le moment."
                            : "Aucune espèce ne correspond à ces filtres."}
                    </Text>
                }
            />
        </View>
    );
}

function Progress({
    entries,
    color,
}: {
    entries: CollectionEntry[];
    color: CollectionKind["color"];
}) {
    const colors = useThemeColors();
    const { found, total, percent } = getProgress(entries);
    return (
        <View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={`${found} espèces découvertes sur ${total}`}
            accessibilityValue={{ min: 0, max: 100, now: percent }}
            className="gap-2 rounded-2xl bg-surface p-4"
        >
            <View className="flex-row items-end justify-between">
                <Text className="text-3xl font-bold text-foreground">
                    {percent} %
                </Text>
                <Text className="text-sm text-foreground-muted">
                    {found} / {total} espèces
                </Text>
            </View>
            <View style={[styles.track, { backgroundColor: colors.chip }]}>
                <View
                    style={[
                        styles.bar,
                        {
                            width: `${percent}%`,
                            backgroundColor: colors[color],
                        },
                    ]}
                />
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    content: { padding: 16, gap: GAP },
    row: { gap: GAP },
    // The cards of an incomplete last row keep the width of the others.
    cell: { flex: 1, maxWidth: `${100 / COLUMNS}%` },
    track: { height: 8, borderRadius: 4, overflow: "hidden" },
    bar: { height: 8, borderRadius: 4 },
});
