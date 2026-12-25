import { Link } from "expo-router";
import { Alert, Linking, Platform, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    type ListChoiceOption,
    ListChoiceRow,
} from "@/components/list-choice-row";
import { ListRow } from "@/components/list-row";
import { ListSection } from "@/components/list-section";
import { ListSwitchRow } from "@/components/list-switch-row";
import { session } from "@/features/auth";
import {
    setSimulationScenario,
    SIMULATION_SCENARIO_OPTIONS,
    useSimulationScenario,
} from "@/features/hike-session";
import {
    formatStorage,
    MAP_MODE_OPTIONS,
    OFFLINE_MAP_EXPIRY_MS,
    type OfflineStorage,
    OFFLINE_NETWORK_OPTIONS,
    setMapMode,
    setMapThreeD,
    setOfflineMapType,
    setOfflineNetwork,
    useMapMode,
    useMapThreeD,
    useOfflineMapType,
    useOfflineNetwork,
    useOfflineStorage,
} from "@/features/map";
import {
    setBatterySaverPreference,
    useBatterySaver,
    useBatterySaverPreference,
} from "@/hooks/use-battery-saver";
import { PhotoOutboxDevSection } from "@/features/photo-outbox";
import {
    setThemePreference,
    useThemePreference,
} from "@/hooks/use-theme-preference";

/** Shown under the settings that are displayed but not wired yet. */
const NOT_WIRED = "Bientôt disponible";

const VISIBILITY_OPTIONS = [
    { value: "private", label: "Privé" },
    { value: "friends", label: "Amis" },
    { value: "public", label: "Public" },
] as const satisfies readonly ListChoiceOption<string>[];

/** Categories that follow the default visibility unless set on their own. */
const VISIBILITY_CATEGORIES = [
    {
        label: "Photos",
        icon: { ios: "camera.fill", material: "photo_camera" },
    },
    {
        label: "Collections",
        icon: { ios: "leaf.fill", material: "local_florist" },
    },
    {
        label: "Randonnées",
        icon: { ios: "figure.hiking", material: "hiking" },
    },
] as const;

const THEME_OPTIONS = [
    { value: "system", label: "Système" },
    { value: "light", label: "Clair" },
    { value: "dark", label: "Sombre" },
] as const satisfies readonly ListChoiceOption<string>[];

const OFFLINE_EXPIRY_DAYS = Math.round(
    OFFLINE_MAP_EXPIRY_MS / (24 * 60 * 60 * 1000),
);

/** "241 Mo · 2 sentiers", "Aucune carte", or "…" while measuring. */
function describeStorage(storage: OfflineStorage | null): string {
    if (!storage) return "…";
    if (storage.trails === 0) return "Aucune carte";
    const trails = `${storage.trails} sentier${storage.trails > 1 ? "s" : ""}`;
    return storage.bytes === null
        ? trails
        : `${formatStorage(storage.bytes)} · ${trails}`;
}

function confirmDeleteOfflineMaps(deleteAll: () => Promise<void>) {
    Alert.alert(
        "Supprimer les cartes hors ligne ?",
        "Elles seront retirées du téléphone. Tu pourras les télécharger à nouveau.",
        [
            { text: "Annuler", style: "cancel" },
            {
                text: "Supprimer",
                style: "destructive",
                onPress: () => void deleteAll(),
            },
        ],
    );
}

const BATTERY_SAVER_OPTIONS = [
    { value: "auto", label: "Auto" },
    { value: "on", label: "Activée" },
    { value: "off", label: "Désactivée" },
] as const satisfies readonly ListChoiceOption<string>[];

/** Settings screen, opened from the gear button of the map (TRA-127). */
export function SettingsScreen() {
    const themePreference = useThemePreference();
    const mapMode = useMapMode();
    const mapThreeD = useMapThreeD();
    const offlineNetwork = useOfflineNetwork();
    const offlineMapType = useOfflineMapType();
    const offlineStorage = useOfflineStorage();
    const batterySaver = useBatterySaverPreference();
    // On now (chosen, or the phone's power saver): relief map, in 2D.
    const savingBattery = useBatterySaver();
    const simulationScenario = useSimulationScenario();

    return (
        <SafeAreaView
            className="flex-1 bg-screen"
            edges={["bottom", "left", "right"]}
        >
            <ScrollView contentContainerClassName="gap-5 p-4">
                <ListSection title="Compte">
                    <Link href="/settings/personal-info" asChild>
                        <ListRow
                            label="Modifier mes informations"
                            description="Informations personnelles"
                            icon={{ ios: "person.fill", material: "person" }}
                            showChevron
                        />
                    </Link>
                </ListSection>

                {/* No story yet: default first, then per category, per item later with the community part. */}
                <ListSection title="Confidentialité">
                    <ListChoiceRow
                        label="Visibilité par défaut"
                        description={NOT_WIRED}
                        icon={{ ios: "eye.fill", material: "visibility" }}
                        options={VISIBILITY_OPTIONS}
                    />
                    {VISIBILITY_CATEGORIES.map((category) => (
                        <ListRow
                            key={category.label}
                            label={category.label}
                            icon={category.icon}
                            value="Par défaut"
                            showChevron
                            disabled
                        />
                    ))}
                </ListSection>

                {/* No ticket builds the notification system yet. */}
                <ListSection title="Notifications">
                    <ListSwitchRow
                        label="Notifications"
                        description={NOT_WIRED}
                        icon={{ ios: "bell.fill", material: "notifications" }}
                        value={false}
                    />
                </ListSection>

                {/* In memory until the app can persist settings on the device. */}
                <ListSection title="Affichage">
                    <ListChoiceRow
                        label="Thème"
                        icon={{ ios: "moon.fill", material: "dark_mode" }}
                        options={THEME_OPTIONS}
                        value={themePreference}
                        onChange={setThemePreference}
                    />
                </ListSection>

                <ListSection title="Carte">
                    <ListChoiceRow
                        label="Fond de carte"
                        icon={{ ios: "map.fill", material: "map" }}
                        description={
                            savingBattery
                                ? "Relief, pendant l’économie de batterie"
                                : undefined
                        }
                        options={MAP_MODE_OPTIONS}
                        value={savingBattery ? "topo" : mapMode}
                        onChange={setMapMode}
                        disabled={savingBattery}
                    />
                    <ListSwitchRow
                        label="Relief 3D"
                        description={
                            savingBattery
                                ? "Coupé pendant l’économie de batterie"
                                : "Terrain en volume, sur la carte et pendant la rando"
                        }
                        icon={{ ios: "mountain.2.fill", material: "landscape" }}
                        value={mapThreeD && !savingBattery}
                        onValueChange={setMapThreeD}
                        disabled={savingBattery}
                    />
                    {/* Bonus feature 11.2 (TRA-75). */}
                    <ListSwitchRow
                        label="Afficher le compagnon"
                        description={NOT_WIRED}
                        icon={{ ios: "pawprint.fill", material: "pets" }}
                        value={false}
                    />
                </ListSection>

                {/* The web keeps no maps offline. */}
                {Platform.OS !== "web" && (
                    <ListSection title="Cartes hors ligne">
                        <ListChoiceRow
                            label="Fond téléchargé"
                            description="Pour suivre une rando sans réseau. Relief ≈ 50 Mo, Satellite ≈ 100 à 150 Mo par sentier."
                            icon={{
                                ios: "arrow.down.circle",
                                material: "download",
                            }}
                            options={MAP_MODE_OPTIONS}
                            value={offlineMapType ?? undefined}
                            onChange={setOfflineMapType}
                        />
                        <ListChoiceRow
                            label="Réseau"
                            description="Pour télécharger la carte d’un sentier."
                            icon={{ ios: "wifi", material: "wifi" }}
                            options={OFFLINE_NETWORK_OPTIONS}
                            value={offlineNetwork}
                            onChange={setOfflineNetwork}
                        />
                        <ListRow
                            label="Espace utilisé"
                            description={`Les cartes inutilisées depuis ${OFFLINE_EXPIRY_DAYS} jours sont supprimées.`}
                            icon={{ ios: "internaldrive", material: "storage" }}
                            value={describeStorage(offlineStorage.storage)}
                        />
                        <ListRow
                            label="Supprimer les cartes hors ligne"
                            tone="danger"
                            disabled={
                                !offlineStorage.storage ||
                                offlineStorage.storage.trails === 0
                            }
                            onPress={() =>
                                confirmDeleteOfflineMaps(
                                    offlineStorage.deleteAll,
                                )
                            }
                        />
                    </ListSection>
                )}

                <ListSection title="Batterie">
                    <ListChoiceRow
                        label="Économie de batterie"
                        description="Carte plus sobre (Relief en 2D, moins animée) et GPS moins précis : ta trace a un peu moins de détails. Auto suit le mode économie d’énergie du téléphone."
                        icon={{
                            ios: "battery.25percent",
                            material: "battery_saver",
                        }}
                        options={BATTERY_SAVER_OPTIONS}
                        value={batterySaver}
                        onChange={setBatterySaverPreference}
                    />
                    {Platform.OS === "android" && (
                        <ListRow
                            label="Enregistrement écran verrouillé"
                            description="Si ta trace s’interrompt, retire Traily des économies de batterie du téléphone"
                            icon={{
                                ios: "battery.100",
                                material: "battery_alert",
                            }}
                            showChevron
                            onPress={() => void Linking.openSettings()}
                        />
                    )}
                </ListSection>

                {/* Development builds only: walks a trail without going
                    there, on the web and the simulators. */}
                {__DEV__ && (
                    <ListSection title="Développement">
                        <ListChoiceRow
                            label="Parcours simulé"
                            description="Remplace le GPS du téléphone pendant une rando"
                            icon={{
                                ios: "location.fill",
                                material: "my_location",
                            }}
                            options={SIMULATION_SCENARIO_OPTIONS}
                            value={simulationScenario}
                            onChange={setSimulationScenario}
                        />
                    </ListSection>
                )}

                <ListSection title="Informations">
                    <Link href="/settings/credits" asChild>
                        <ListRow
                            label="Crédits"
                            description="Fournisseurs des cartes"
                            icon={{ ios: "info.circle.fill", material: "info" }}
                            showChevron
                        />
                    </Link>
                    <Link href="/settings/onboarding" asChild>
                        <ListRow
                            label="Revoir l’onboarding éthique"
                            icon={{ ios: "leaf.circle.fill", material: "eco" }}
                            showChevron
                        />
                    </Link>
                </ListSection>

                {__DEV__ && <PhotoOutboxDevSection />}

                <ListSection>
                    {/* The root guard then shows the login screen. */}
                    <ListRow
                        label="Se déconnecter"
                        tone="danger"
                        onPress={session.logout}
                    />
                </ListSection>
            </ScrollView>
        </SafeAreaView>
    );
}
