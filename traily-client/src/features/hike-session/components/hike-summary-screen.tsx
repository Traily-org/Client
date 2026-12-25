import { type ReactNode, useState } from "react";
import {
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    Text,
    TextInput,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import type { ListChoiceOption } from "@/components/list-choice-row";
import { ListChoiceRow } from "@/components/list-choice-row";
import { ListSection } from "@/components/list-section";
import { TrailRouteMap } from "@/features/map";

import { useHikeSummary } from "../hooks/use-hike-summary";
import {
    formatAltitude,
    formatDistanceKm,
    formatElapsed,
} from "../services/hike-metrics";
import {
    type HikeSummary,
    type HikeVisibility,
    MAX_NOTE_LENGTH,
} from "../services/hike-summary";

const VISIBILITY_OPTIONS = [
    { value: "private", label: "Privée" },
    { value: "public", label: "Publique" },
] as const satisfies readonly ListChoiceOption<HikeVisibility>[];

/** "vendredi 25 décembre à 14:05" */
function formatStart(startedAt: number): string {
    const date = new Date(startedAt);
    const day = date.toLocaleDateString("fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "long",
    });
    const time = date.toLocaleTimeString("fr-FR", {
        hour: "2-digit",
        minute: "2-digit",
    });
    return `${day} à ${time}`;
}

/**
 * Summary of the hike that just ended: the walker's track and figures, a note
 * and who can see it, then save or delete it. It stays open until one of them
 * is chosen. Without network, the hike leaves later, from the sync queue.
 */
export function HikeSummaryScreen() {
    const { hike, pending, error, save, remove } = useHikeSummary();
    const [note, setNote] = useState("");
    const [visibility, setVisibility] = useState<HikeVisibility>("private");
    const [confirming, setConfirming] = useState(false);

    // Saved or deleted: the screen is closing.
    if (!hike) return <View className="flex-1 bg-screen" />;

    return (
        <SafeAreaView className="flex-1 bg-screen" edges={["bottom"]}>
            <KeyboardAvoidingView
                behavior={Platform.OS === "ios" ? "padding" : undefined}
                // Height of the modal's header.
                keyboardVerticalOffset={56}
                className="flex-1"
            >
                <ScrollView
                    className="flex-1"
                    contentContainerClassName="gap-6 p-4"
                    keyboardShouldPersistTaps="handled"
                >
                    <View className="gap-1">
                        <Text
                            accessibilityRole="header"
                            className="text-2xl font-bold text-foreground"
                        >
                            {hike.trail.name}
                        </Text>
                        <Text className="text-sm text-foreground-muted">
                            {formatStart(hike.startedAt)}
                        </Text>
                    </View>
                    <TrackMap hike={hike} />
                    <Figures hike={hike} />
                    <View className="gap-1.5">
                        <Text className="px-1 text-sm font-semibold text-foreground-muted">
                            Note
                        </Text>
                        <TextInput
                            accessibilityLabel="Note"
                            value={note}
                            onChangeText={setNote}
                            maxLength={MAX_NOTE_LENGTH}
                            multiline
                            placeholder="Un souvenir de cette randonnée ? (facultatif)"
                            placeholderClassName="text-foreground-muted"
                            textAlignVertical="top"
                            className="min-h-24 rounded-2xl bg-surface p-4 text-base text-foreground"
                        />
                    </View>
                    <ListSection>
                        <ListChoiceRow
                            label="Qui peut la voir ?"
                            description={
                                visibility === "private"
                                    ? "Toi seulement"
                                    : "Tous les randonneurs, avec le tracé"
                            }
                            options={VISIBILITY_OPTIONS}
                            value={visibility}
                            onChange={setVisibility}
                        />
                    </ListSection>
                    {error && (
                        <Text
                            accessibilityRole="alert"
                            className="text-center text-sm text-danger"
                        >
                            {error}
                        </Text>
                    )}
                    {confirming ? (
                        <View className="gap-3">
                            <Text className="text-center text-base text-foreground">
                                Supprimer cette randonnée ? Son tracé sera
                                perdu.
                            </Text>
                            <View className="flex-row gap-3">
                                <Action
                                    label="Annuler"
                                    disabled={pending}
                                    onPress={() => setConfirming(false)}
                                />
                                <Action
                                    label="Supprimer"
                                    tone="danger"
                                    disabled={pending}
                                    onPress={() => void remove()}
                                />
                            </View>
                        </View>
                    ) : (
                        <View className="gap-3">
                            <View className="flex-row">
                                <Action
                                    label="Sauvegarder"
                                    tone="main"
                                    disabled={pending}
                                    onPress={() =>
                                        void save({ note, visibility })
                                    }
                                />
                            </View>
                            <View className="flex-row">
                                <Action
                                    label="Supprimer la randonnée"
                                    tone="danger"
                                    disabled={pending}
                                    onPress={() => setConfirming(true)}
                                />
                            </View>
                        </View>
                    )}
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

function TrackMap({ hike }: { hike: HikeSummary }) {
    if (hike.path.length === 0) {
        return (
            <Text className="text-base text-foreground-muted">
                Pas de tracé : le GPS n’a pas donné assez de positions.
            </Text>
        );
    }
    return (
        <View className="h-56 overflow-hidden rounded-2xl bg-placeholder">
            <TrailRouteMap route={hike.path} interactive={false} />
        </View>
    );
}

function Figures({ hike }: { hike: HikeSummary }) {
    return (
        <View className="flex-row flex-wrap gap-y-4 rounded-2xl bg-surface p-4">
            <Figure label="Distance">
                {formatDistanceKm(hike.distanceM / 1000)}
            </Figure>
            <Figure label="Temps de marche">
                {formatElapsed(hike.movingTimeMs)}
            </Figure>
            <Figure label="Dénivelé positif">
                {formatAltitude(hike.elevationGainM)}
            </Figure>
            <Figure label="Dénivelé négatif">
                {formatAltitude(hike.elevationLossM)}
            </Figure>
        </View>
    );
}

function Figure({ label, children }: { label: string; children: ReactNode }) {
    return (
        <View accessible className="w-1/2 gap-0.5">
            <Text className="text-sm text-foreground-muted">{label}</Text>
            <Text className="text-xl font-semibold text-foreground">
                {children}
            </Text>
        </View>
    );
}

const ACTION_TONES = {
    main: { button: "bg-accent", text: "text-on-accent" },
    plain: { button: "bg-chip", text: "text-foreground" },
    danger: { button: "bg-surface", text: "text-danger" },
};

interface ActionProps {
    label: string;
    tone?: keyof typeof ACTION_TONES;
    disabled: boolean;
    onPress: () => void;
}

function Action({ label, tone = "plain", disabled, onPress }: ActionProps) {
    const { button, text } = ACTION_TONES[tone];
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            aria-disabled={disabled}
            disabled={disabled}
            onPress={onPress}
            className={`min-h-12 flex-1 items-center justify-center rounded-xl px-4 py-3 ${button} ${
                disabled ? "opacity-50" : ""
            }`}
        >
            <Text className={`text-base font-semibold ${text}`}>{label}</Text>
        </Pressable>
    );
}
