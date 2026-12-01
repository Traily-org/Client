import { Image } from "expo-image";
import { useState, useSyncExternalStore } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MIN_TOUCH_TARGET } from "@/constants/accessibility";
import { withAlpha } from "@/constants/theme-colors";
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
import type { MapMode } from "../style/map-styles";

/** Look of each base map, captured from Mapbox around Annecy. */
const PREVIEWS: Record<MapMode, number> = {
    topo: require("../assets/offline-map-topo.png"),
    satellite: require("../assets/offline-map-satellite.jpg"),
};

/** How heavy each base map is offline, to choose. */
const WEIGHTS: Record<MapMode, string> = {
    topo: "Plus léger",
    satellite: "Plus lourd (jusqu’à 150 Mo)",
};

const SETTINGS_HINT = "modifiable dans Paramètres > Carte";

/**
 * Offers to download the picked trail's map for the hike without network,
 * over the map. The first time, the walker picks the base map, previewed,
 * which is kept for the next ones and changes in the settings. "Plus tard"
 * leaves a button in the hike card to download it then.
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
    const insets = useSafeAreaInsets();
    const colors = useThemeColors();

    // The last offer stays on screen while the modal fades out, as it was
    // opened: with the choice of base map if none was made yet.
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

    const typeLabel =
        MAP_MODE_OPTIONS.find((option) => option.value === savedType)?.label ??
        "";
    const networkNote =
        network === "wifi"
            ? "Téléchargement en Wi-Fi seulement."
            : "Téléchargement en Wi-Fi ou en données mobiles.";

    return (
        <Modal
            visible={offer !== null}
            transparent
            animationType="fade"
            statusBarTranslucent
            onRequestClose={closeOfflineOffer}
        >
            <View
                className="flex-1 justify-end"
                style={{ backgroundColor: withAlpha(colors.shadow, 0.4) }}
            >
                {/* A tap beside the card: later. */}
                <Pressable
                    onPress={closeOfflineOffer}
                    accessible={false}
                    importantForAccessibility="no"
                    className="absolute inset-0"
                />
                <View
                    accessibilityViewIsModal
                    className="gap-4 rounded-t-3xl bg-surface px-5 pt-5"
                    style={{ paddingBottom: insets.bottom + 16 }}
                >
                    <View className="gap-1">
                        <Text
                            accessibilityRole="header"
                            className="text-lg font-semibold text-foreground"
                        >
                            Carte hors ligne
                        </Text>
                        <Text className="text-sm text-foreground">
                            Télécharger la carte de « {shown?.name} » pour
                            suivre la rando sans réseau ?
                        </Text>
                    </View>

                    {askType ? (
                        <View className="gap-2">
                            <Text className="text-sm text-foreground-muted">
                                Choisis le fond à télécharger :
                            </Text>
                            <View
                                accessibilityRole="radiogroup"
                                accessibilityLabel="Fond de carte hors ligne"
                                className="flex-row gap-3"
                            >
                                {MAP_MODE_OPTIONS.map((option) => (
                                    <TypeOption
                                        key={option.value}
                                        mode={option.value}
                                        label={option.label}
                                        selected={choice === option.value}
                                        onSelect={setChoice}
                                    />
                                ))}
                            </View>
                            <Text className="text-[10px] text-foreground-muted">
                                © Mapbox © OpenStreetMap © Maxar
                            </Text>
                            <Text className="text-xs text-foreground-muted">
                                Ce choix sera mémorisé : tu pourras le changer
                                dans Paramètres &gt; Carte.
                            </Text>
                        </View>
                    ) : (
                        <Text className="text-xs text-foreground-muted">
                            Fond {typeLabel}
                            {terrain ? " avec relief 3D" : ""} · {SETTINGS_HINT}
                        </Text>
                    )}
                    <Text className="text-xs text-foreground-muted">
                        {networkNote}
                    </Text>

                    <View className="flex-row gap-3">
                        <Pressable
                            onPress={closeOfflineOffer}
                            accessibilityRole="button"
                            className="flex-1 items-center justify-center rounded-xl bg-chip"
                            style={{ minHeight: MIN_TOUCH_TARGET }}
                        >
                            <Text className="font-semibold text-foreground">
                                Plus tard
                            </Text>
                        </Pressable>
                        <Pressable
                            onPress={download}
                            disabled={!type}
                            accessibilityRole="button"
                            accessibilityState={{ disabled: !type }}
                            className={`flex-1 items-center justify-center rounded-xl bg-accent ${type ? "" : "opacity-40"}`}
                            style={{ minHeight: MIN_TOUCH_TARGET }}
                        >
                            <Text className="font-semibold text-on-accent">
                                Télécharger
                            </Text>
                        </Pressable>
                    </View>
                </View>
            </View>
        </Modal>
    );
}

interface TypeOptionProps {
    mode: MapMode;
    label: string;
    selected: boolean;
    onSelect: (mode: MapMode) => void;
}

/** A base map to download, with its preview and how heavy it is. */
function TypeOption({ mode, label, selected, onSelect }: TypeOptionProps) {
    return (
        <Pressable
            onPress={() => onSelect(mode)}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={`${label}, ${WEIGHTS[mode]}`}
            className={`flex-1 overflow-hidden rounded-2xl border-2 ${selected ? "border-accent" : "border-separator"}`}
        >
            <Image
                source={PREVIEWS[mode]}
                contentFit="cover"
                style={{ width: "100%", aspectRatio: 3 / 2 }}
                accessible={false}
            />
            <View className="gap-0.5 bg-surface px-3 py-2">
                <Text className="font-semibold text-foreground">{label}</Text>
                <Text className="text-xs text-foreground-muted">
                    {WEIGHTS[mode]}
                </Text>
            </View>
        </Pressable>
    );
}
