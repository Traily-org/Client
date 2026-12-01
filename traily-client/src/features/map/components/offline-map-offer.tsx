import { Image } from "expo-image";
import { useEffect, useState, useSyncExternalStore } from "react";
import { BackHandler, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
    FadeIn,
    FadeOut,
    SlideInDown,
    SlideOutDown,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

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

const SHEET_ENTER_MS = 260;
const SHEET_EXIT_MS = 200;

function labelOf(mode: MapMode): string {
    return (
        MAP_MODE_OPTIONS.find((option) => option.value === mode)?.label ?? mode
    );
}

/**
 * Offers to download the picked trail's map for the hike without network,
 * in a sheet at the bottom of the screen, laid over it (not a `Modal`,
 * whose Android window stops short of the screen's bottom edge). The first time, the walker picks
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
    const insets = useSafeAreaInsets();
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

    // Android's back button: later.
    useEffect(() => {
        if (!offer) return;
        const subscription = BackHandler.addEventListener(
            "hardwareBackPress",
            () => {
                closeOfflineOffer();
                return true;
            },
        );
        return () => subscription.remove();
    }, [offer]);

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
        // Always there, the sheet and its veil slide and fade out.
        <View style={styles.root}>
            {offer && (
                <>
                    {/* A tap beside the sheet: later. */}
                    <Animated.View
                        entering={FadeIn.duration(SHEET_ENTER_MS)}
                        exiting={FadeOut.duration(SHEET_EXIT_MS)}
                        style={[
                            StyleSheet.absoluteFill,
                            { backgroundColor: withAlpha(colors.shadow, 0.45) },
                        ]}
                    >
                        <Pressable
                            onPress={closeOfflineOffer}
                            accessible={false}
                            importantForAccessibility="no"
                            style={StyleSheet.absoluteFill}
                        />
                    </Animated.View>
                    <Animated.View
                        entering={SlideInDown.duration(SHEET_ENTER_MS)}
                        exiting={SlideOutDown.duration(SHEET_EXIT_MS)}
                        accessibilityViewIsModal
                        style={[
                            styles.sheet,
                            {
                                backgroundColor: colors.surface,
                                paddingBottom: insets.bottom + 16,
                            },
                        ]}
                    >
                        <View
                            style={[
                                styles.handle,
                                { backgroundColor: colors.separator },
                            ]}
                        />

                        <View style={styles.header}>
                            <View
                                style={[
                                    styles.headerIcon,
                                    {
                                        backgroundColor: withAlpha(
                                            colors.accent,
                                            0.14,
                                        ),
                                    },
                                ]}
                            >
                                <Icon
                                    ios="arrow.down.circle.fill"
                                    material="download"
                                    size={22}
                                    color={colors.accent}
                                />
                            </View>
                            <View style={styles.headerText}>
                                <Text
                                    accessibilityRole="header"
                                    style={[
                                        styles.title,
                                        { color: colors.foreground },
                                    ]}
                                >
                                    Carte hors ligne
                                </Text>
                                <Text
                                    numberOfLines={1}
                                    style={[styles.subtitle, { color: muted }]}
                                >
                                    {shown?.name}
                                </Text>
                            </View>
                        </View>

                        <Text
                            style={[styles.body, { color: colors.foreground }]}
                        >
                            Garde la carte de ce sentier pour suivre la rando
                            sans réseau.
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
                                <Text
                                    style={[styles.credits, { color: muted }]}
                                >
                                    Aperçus © Mapbox © OpenStreetMap © Maxar
                                </Text>
                                <Text style={[styles.note, { color: muted }]}>
                                    Ton choix sera mémorisé, modifiable dans
                                    Paramètres &gt; Cartes hors ligne.
                                </Text>
                            </View>
                        ) : (
                            savedType && (
                                <View
                                    style={[
                                        styles.summary,
                                        {
                                            backgroundColor:
                                                colors["surface-muted"],
                                        },
                                    ]}
                                >
                                    <Image
                                        source={PREVIEWS[savedType]}
                                        contentFit="cover"
                                        style={styles.thumbnail}
                                        accessible={false}
                                    />
                                    <View style={styles.headerText}>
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
                                        <Text
                                            style={[
                                                styles.note,
                                                { color: muted },
                                            ]}
                                        >
                                            Modifiable dans Paramètres &gt;
                                            Cartes hors ligne
                                        </Text>
                                    </View>
                                </View>
                            )
                        )}

                        <Text style={[styles.note, { color: muted }]}>
                            {details}
                        </Text>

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
                                pressedBackground={withAlpha(
                                    colors.accent,
                                    0.8,
                                )}
                                color={colors["on-accent"]}
                            />
                        </View>
                    </Animated.View>
                </>
            )}
        </View>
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
    root: {
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        justifyContent: "flex-end",
        // Lets the map through while no offer shows.
        pointerEvents: "box-none",
    },
    sheet: {
        gap: 14,
        paddingHorizontal: 20,
        paddingTop: 8,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
    },
    handle: {
        alignSelf: "center",
        width: 36,
        height: 5,
        borderRadius: 3,
        marginBottom: 4,
    },
    header: { flexDirection: "row", alignItems: "center", gap: 12 },
    headerIcon: {
        width: 44,
        height: 44,
        borderRadius: 12,
        alignItems: "center",
        justifyContent: "center",
    },
    headerText: { flex: 1, gap: 2 },
    title: { fontSize: 18, fontWeight: "700" },
    subtitle: { fontSize: 14 },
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
    credits: { fontSize: 10 },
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
