import { Image } from "expo-image";
import { useState, useSyncExternalStore } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/bottom-sheet";
import { Icon } from "@/components/icon";
import { MIN_TOUCH_TARGET } from "@/constants/accessibility";
import { withAlpha } from "@/constants/theme-colors";
import { usePressed } from "@/hooks/use-pressed";
import { useThemeColors } from "@/hooks/use-theme-colors";

import { MAP_MODE_OPTIONS } from "../hooks/use-map-mode";
import { useMapThreeD } from "../hooks/use-map-three-d";
import {
    setOfflineMapType,
    useOfflineMapType,
} from "../hooks/use-offline-map-type";
import { useOfflineNetwork } from "../hooks/use-offline-network";
import {
    closeOfflineOffer,
    getOfflineOffer,
    type OfflineOfferTrail,
    requestTrailMap,
    subscribeOfflineOffer,
} from "../services/offline-offer";
import {
    OFFLINE_MAP_SIZES,
    OFFLINE_RELIEF_SIZE,
} from "../services/offline-trail-plan";
import type { MapMode } from "../style/map-styles";

/** Look of each base map, captured from Mapbox around Annecy. */
const PREVIEWS: Record<MapMode, number> = {
    topo: require("../assets/offline-map-topo.png"),
    satellite: require("../assets/offline-map-satellite.jpg"),
};

function labelOf(mode: MapMode): string {
    return (
        MAP_MODE_OPTIONS.find((option) => option.value === mode)?.label ?? mode
    );
}

/**
 * Offers to download the picked trail's map for the hike without network,
 * in a sheet at the bottom of the screen. The first time, the walker picks
 * the base map, previewed with its rough size; the choice is kept for the
 * next ones and changes in the settings. "Plus tard" leaves a button in
 * the hike card to download it then.
 */
export function OfflineMapOffer() {
    const offer = useSyncExternalStore(
        subscribeOfflineOffer,
        getOfflineOffer,
        getOfflineOffer,
    );
    const savedType = useOfflineMapType();
    const terrain = useMapThreeD();
    const network = useOfflineNetwork();
    const colors = useThemeColors();

    // The offer as it was opened: with the choice of base map if none was
    // made yet.
    const [shown, setShown] = useState<OfflineOfferTrail | null>(offer);
    const [askType, setAskType] = useState(savedType === null);
    const [choice, setChoice] = useState<MapMode | null>(savedType);
    if (offer && offer !== shown) {
        setShown(offer);
        setAskType(savedType === null);
        setChoice(savedType);
    }

    const type = askType ? choice : savedType;
    function download() {
        if (!shown || !type) return;
        if (type !== savedType) setOfflineMapType(type);
        requestTrailMap(shown.id);
        closeOfflineOffer();
    }

    const muted = colors["foreground-muted"];
    const details = [
        terrain ? `Relief 3D : + ${OFFLINE_RELIEF_SIZE}` : null,
        network === "wifi" ? "Wi-Fi seulement" : "Wi-Fi ou données mobiles",
    ]
        .filter((part) => part !== null)
        .join(" · ");

    return (
        <BottomSheet
            visible={offer !== null}
            title="Carte hors ligne"
            subtitle={shown?.name}
            ios="arrow.down.circle.fill"
            material="download"
            onClose={closeOfflineOffer}
        >
            <Text style={[styles.body, { color: colors.foreground }]}>
                Garde la carte de ce sentier pour suivre la rando sans réseau.
            </Text>

            {askType ? (
                <View style={styles.choice}>
                    <View
                        accessibilityRole="radiogroup"
                        accessibilityLabel="Fond de carte à télécharger"
                        style={styles.options}
                    >
                        {MAP_MODE_OPTIONS.map((option) => (
                            <TypeOption
                                key={option.value}
                                mode={option.value}
                                selected={choice === option.value}
                                onSelect={setChoice}
                            />
                        ))}
                    </View>
                    <Text style={[styles.note, { color: muted }]}>
                        Ton choix sera mémorisé, modifiable dans Paramètres &gt;
                        Cartes hors ligne.
                    </Text>
                </View>
            ) : (
                savedType && (
                    <View
                        style={[
                            styles.summary,
                            {
                                backgroundColor: colors["surface-muted"],
                            },
                        ]}
                    >
                        <Image
                            source={PREVIEWS[savedType]}
                            contentFit="cover"
                            style={styles.thumbnail}
                            accessible={false}
                        />
                        <View style={styles.summaryText}>
                            <Text
                                style={[
                                    styles.optionLabel,
                                    { color: colors.foreground },
                                ]}
                            >
                                {labelOf(savedType)}{" "}
                                <Text style={{ color: muted }}>
                                    {OFFLINE_MAP_SIZES[savedType]}
                                </Text>
                            </Text>
                            <Text style={[styles.note, { color: muted }]}>
                                Modifiable dans Paramètres &gt; Cartes hors
                                ligne
                            </Text>
                        </View>
                    </View>
                )
            )}

            <Text style={[styles.note, { color: muted }]}>{details}</Text>

            <View style={styles.buttons}>
                <SheetButton
                    label="Plus tard"
                    onPress={closeOfflineOffer}
                    background={colors.chip}
                    pressedBackground={colors["surface-pressed"]}
                    color={colors.foreground}
                />
                <SheetButton
                    label="Télécharger"
                    onPress={download}
                    disabled={!type}
                    background={colors.accent}
                    pressedBackground={withAlpha(colors.accent, 0.8)}
                    color={colors["on-accent"]}
                />
            </View>
        </BottomSheet>
    );
}

interface TypeOptionProps {
    mode: MapMode;
    selected: boolean;
    onSelect: (mode: MapMode) => void;
}

/** A base map to download: its preview, name and rough size. */
function TypeOption({ mode, selected, onSelect }: TypeOptionProps) {
    const colors = useThemeColors();
    const label = labelOf(mode);
    return (
        <Pressable
            onPress={() => onSelect(mode)}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={`${label}, ${OFFLINE_MAP_SIZES[mode]}`}
            style={[
                styles.option,
                {
                    borderColor: selected ? colors.accent : colors.separator,
                    backgroundColor: colors.surface,
                },
            ]}
        >
            <Image
                source={PREVIEWS[mode]}
                contentFit="cover"
                style={styles.preview}
                accessible={false}
            />
            {selected && (
                <View
                    style={[styles.check, { backgroundColor: colors.accent }]}
                >
                    <Icon
                        ios="checkmark"
                        material="check"
                        size={14}
                        color={colors["on-accent"]}
                    />
                </View>
            )}
            <View style={styles.optionText}>
                <Text
                    style={[styles.optionLabel, { color: colors.foreground }]}
                >
                    {label}
                </Text>
                <Text
                    style={[
                        styles.optionSize,
                        { color: colors["foreground-muted"] },
                    ]}
                >
                    {OFFLINE_MAP_SIZES[mode]}
                </Text>
            </View>
        </Pressable>
    );
}

interface SheetButtonProps {
    label: string;
    onPress: () => void;
    disabled?: boolean;
    background: string;
    pressedBackground: string;
    color: string;
}

function SheetButton({
    label,
    onPress,
    disabled = false,
    background,
    pressedBackground,
    color,
}: SheetButtonProps) {
    const { pressed, pressHandlers } = usePressed();
    return (
        <Pressable
            onPress={onPress}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityState={{ disabled }}
            {...pressHandlers}
            style={[
                styles.button,
                {
                    backgroundColor: pressed ? pressedBackground : background,
                    opacity: disabled ? 0.4 : 1,
                },
            ]}
        >
            <Text style={[styles.buttonLabel, { color }]}>{label}</Text>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    summaryText: { flex: 1, gap: 2 },
    body: { fontSize: 15, lineHeight: 21 },
    choice: { gap: 8 },
    options: { flexDirection: "row", gap: 12 },
    option: {
        flex: 1,
        borderWidth: 2,
        borderRadius: 16,
        overflow: "hidden",
    },
    preview: { width: "100%", aspectRatio: 4 / 3 },
    check: {
        position: "absolute",
        top: 8,
        right: 8,
        width: 24,
        height: 24,
        borderRadius: 12,
        alignItems: "center",
        justifyContent: "center",
    },
    optionText: { paddingHorizontal: 12, paddingVertical: 10, gap: 2 },
    optionLabel: { fontSize: 15, fontWeight: "600" },
    optionSize: { fontSize: 13 },
    note: { fontSize: 12, lineHeight: 17 },
    summary: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        padding: 10,
        borderRadius: 14,
    },
    thumbnail: { width: 64, height: 48, borderRadius: 8 },
    buttons: { flexDirection: "row", gap: 12, marginTop: 4 },
    button: {
        flex: 1,
        minHeight: MIN_TOUCH_TARGET + 4,
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
    },
    buttonLabel: { fontSize: 16, fontWeight: "600" },
});
