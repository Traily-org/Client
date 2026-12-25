import { useRouter } from "expo-router";
import type { AndroidSymbol, SFSymbol } from "expo-symbols";
import { useEffect, useState } from "react";
import {
    Pressable,
    StyleSheet,
    Text,
    View,
    type StyleProp,
    type ViewStyle,
} from "react-native";
import Animated, {
    cancelAnimation,
    FadeIn,
    FadeInUp,
    FadeOut,
    interpolate,
    LinearTransition,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withDelay,
    withRepeat,
    withTiming,
} from "react-native-reanimated";

import { GlassButton } from "@/components/glass-button";
import { GlassSurface, useGlassColors } from "@/components/glass-surface";
import { Icon } from "@/components/icon";
import {
    type OfflineMapState,
    openOfflineOffer,
    useOfflineMapState,
} from "@/features/map";
import { MIN_TOUCH_TARGET } from "@/constants/accessibility";
import { EASE_OUT, ENTER_DURATION } from "@/constants/motion";
import { withAlpha } from "@/constants/theme-colors";
import { usePressed } from "@/hooks/use-pressed";
import { useThemeColors } from "@/hooks/use-theme-colors";

import { useLiveSpeed } from "../hooks/use-hike-location";
import { useHikeProgress, useHikeSession } from "../hooks/use-hike-session";
import { useSimulationScenario } from "../hooks/use-simulation-scenario";
import {
    formatAltitude,
    formatDirection,
    formatDistanceKm,
    formatDistanceM,
    formatElapsed,
    formatSpeed,
} from "../services/hike-metrics";
import {
    clearHikeTrail,
    endHike,
    muteOffTrailReminders,
    pauseHike,
    resumeHike,
} from "../services/hike-session";
import { bearingBetween } from "../services/polyline";
import type { HikeStatus, HikeTracking } from "../types";
import { HikeLocationBanner } from "./hike-location-banner";

const EXPANDED_WIDTH = 270;
const COMPACT_HEIGHT = 40;
const STOP_WIDTH = 44;
const RESIZE_MS = 240;
const PULSE_MS = 1800;
/** How far the pulse ring spreads around the pill. */
const PULSE_SPREAD = 7;
/** Color of a status or a state on the glass. */
type Tone = "muted" | "success" | "warning";

/** Color of each tone in the current scheme. */
function useToneColors(): Record<Tone, string> {
    const colors = useThemeColors();
    const { inkMuted } = useGlassColors();
    return {
        muted: inkMuted,
        success: colors.success,
        warning: colors.warning,
    };
}

// The time turns amber while paused, so a glance tells whether it counts.
const STATUS: Record<
    HikeStatus,
    { label: string; tone: Tone; ios: SFSymbol; material: AndroidSymbol }
> = {
    running: {
        label: "En cours",
        tone: "success",
        ios: "figure.walk",
        material: "directions_walk",
    },
    paused: {
        label: "En pause",
        tone: "warning",
        ios: "pause.fill",
        material: "pause",
    },
    idle: {
        label: "Prête à partir",
        tone: "muted",
        ios: "flag.fill",
        material: "flag",
    },
};

const RESIZE = LinearTransition.duration(RESIZE_MS).easing(EASE_OUT);

/**
 * Current hike, under the search bar: time and distance in a small glass
 * pill that expands into the hike details on tap. Shown once a trail is
 * picked in the search.
 */
export function HikeStatusCard() {
    const session = useHikeSession();
    const { elapsedMs, distanceKm, progressShare } = useHikeProgress(session);
    const speedMps = useLiveSpeed(session);
    const simulated = useSimulationScenario() !== "off";
    const router = useRouter();
    const [expanded, setExpanded] = useState(false);
    const [confirmingEnd, setConfirmingEnd] = useState(false);
    const offlineMapState = useOfflineMapState();
    const colors = useThemeColors();
    const { ink, inkMuted } = useGlassColors();
    const tones = useToneColors();

    const trail = session.trail;
    if (!trail) return null;

    function handleEnd() {
        setConfirmingEnd(false);
        setExpanded(false);
        endHike();
        router.push("/hike-summary");
    }

    const status = STATUS[session.status];
    const statusColor = tones[status.tone];
    const time = formatElapsed(elapsedMs);
    const distance = formatDistanceKm(distanceKm);

    const offTrail =
        session.status !== "idle" && session.tracking.offTrail
            ? formatDistanceM(session.tracking.distanceToRouteM)
            : null;
    const trailDirection = getTrailDirection(session.tracking);
    const offlineMap = OFFLINE_MAP_TEXT[offlineMapState.status];
    const offlinePercent =
        offlineMapState.status === "downloading"
            ? `${Math.floor(offlineMapState.percentage)} %`
            : null;

    const summary =
        `Randonnée ${status.label.toLowerCase()}, ${time}, ${distance}` +
        (offTrail ? `, hors tracé à ${offTrail}` : "") +
        (offlineMap ? `, ${offlineMap.label(offlineMapState)}` : "");

    // Expanded, the card is a plain glass pane rather than one big button:
    // its header collapses it and the actions are buttons of their own.
    return (
        <>
            {/* Invisible layer behind the open card: a tap anywhere else
                folds it back. */}
            {expanded && (
                <Pressable
                    onPress={() => {
                        setExpanded(false);
                        setConfirmingEnd(false);
                    }}
                    accessible={false}
                    importantForAccessibility="no"
                    style={StyleSheet.absoluteFill}
                />
            )}
            <Animated.View
                entering={FadeInUp.duration(ENTER_DURATION)}
                exiting={FadeOut.duration(RESIZE_MS)}
                layout={RESIZE}
            >
                {expanded ? (
                    <Animated.View
                        entering={FadeIn.duration(RESIZE_MS)}
                        style={styles.expanded}
                    >
                        <GlassSurface
                            style={[
                                StyleSheet.absoluteFill,
                                styles.expandedRadius,
                            ]}
                        />
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`${summary}. Masquer les détails`}
                            onPress={() => {
                                setExpanded(false);
                                setConfirmingEnd(false);
                            }}
                            style={styles.header}
                        >
                            <Icon
                                ios={status.ios}
                                material={status.material}
                                size={18}
                                color={statusColor}
                            />
                            <Text
                                style={[styles.title, { color: ink }]}
                                numberOfLines={2}
                            >
                                {trail.name}
                            </Text>
                            <Icon
                                ios="chevron.up"
                                material="expand_less"
                                size={16}
                                color={inkMuted}
                            />
                        </Pressable>
                        <Text style={[styles.status, { color: statusColor }]}>
                            {status.label}
                        </Text>

                        <View style={styles.stats}>
                            <Stat
                                label="Temps"
                                value={time}
                                color={statusColor}
                            />
                            <Stat label="Parcouru" value={distance} />
                            <Stat
                                label="Restant"
                                value={formatDistanceKm(
                                    trail.distanceKm * (1 - progressShare),
                                )}
                            />
                        </View>
                        {session.status !== "idle" && (
                            <View style={styles.stats}>
                                <Stat
                                    label="Vitesse"
                                    value={formatSpeed(speedMps)}
                                />
                                <Stat
                                    label="Altitude"
                                    value={formatAltitude(
                                        session.tracking.altitudeM,
                                    )}
                                />
                            </View>
                        )}

                        <View
                            style={[
                                styles.track,
                                { backgroundColor: withAlpha(ink, 0.1) },
                            ]}
                        >
                            <View
                                style={[
                                    styles.progress,
                                    {
                                        width: `${progressShare * 100}%`,
                                        backgroundColor: statusColor,
                                    },
                                ]}
                            />
                        </View>
                        <Text style={[styles.note, { color: inkMuted }]}>
                            Parcours : {formatDistanceKm(trail.distanceKm)} ·{" "}
                            {trail.elevationGainM} m D+
                        </Text>
                        {offlineMap && (
                            <View style={styles.offlineRow}>
                                <Icon
                                    ios={offlineMap.ios}
                                    material={offlineMap.material}
                                    size={13}
                                    color={tones[offlineMap.tone]}
                                />
                                <Text
                                    style={[styles.note, { color: inkMuted }]}
                                >
                                    {offlineMap.label(offlineMapState)}
                                </Text>
                            </View>
                        )}
                        {offlineMapState.status === "absent" && (
                            <ActionButton
                                label="Télécharger la carte hors ligne"
                                onPress={() =>
                                    openOfflineOffer({
                                        id: trail.id,
                                        name: trail.name,
                                    })
                                }
                            />
                        )}

                        {session.status !== "idle" &&
                            (confirmingEnd ? (
                                <Animated.View
                                    entering={FadeIn.duration(RESIZE_MS)}
                                    style={styles.confirm}
                                >
                                    <Text
                                        style={[
                                            styles.confirmText,
                                            { color: ink },
                                        ]}
                                    >
                                        Terminer la randonnée ?
                                    </Text>
                                    <View style={styles.actionRow}>
                                        <ActionButton
                                            label="Annuler"
                                            onPress={() =>
                                                setConfirmingEnd(false)
                                            }
                                            style={styles.grow}
                                        />
                                        <ActionButton
                                            label="Terminer"
                                            tone="danger"
                                            onPress={handleEnd}
                                            style={styles.grow}
                                        />
                                    </View>
                                </Animated.View>
                            ) : (
                                // Stop joined to the end of the pause button.
                                <View style={styles.joinedRow}>
                                    <ActionButton
                                        label={
                                            session.status === "running"
                                                ? "Pause"
                                                : "Reprendre"
                                        }
                                        onPress={() =>
                                            session.status === "running"
                                                ? pauseHike()
                                                : resumeHike()
                                        }
                                        style={[
                                            styles.grow,
                                            styles.joinedStart,
                                        ]}
                                    />
                                    <StopButton
                                        onPress={() => setConfirmingEnd(true)}
                                    />
                                </View>
                            ))}
                        {session.status === "idle" && (
                            <>
                                <Text
                                    style={[styles.note, { color: inkMuted }]}
                                >
                                    Appuie sur Démarrer pour lancer le chrono.
                                </Text>
                                <ActionButton
                                    label="Retirer ce sentier"
                                    onPress={clearHikeTrail}
                                />
                            </>
                        )}
                        {simulated && (
                            <Text style={[styles.note, { color: inkMuted }]}>
                                Position simulée.
                            </Text>
                        )}
                    </Animated.View>
                ) : (
                    <View>
                        {/* Still while paused: nothing is going on. */}
                        {session.status !== "paused" && (
                            <PillPulse
                                color={
                                    // Orange of the Démarrer button: the
                                    // pill pulses towards it before the start.
                                    session.status === "idle"
                                        ? colors.accent
                                        : statusColor
                                }
                            />
                        )}
                        <GlassButton
                            accessibilityLabel={`${summary}. Afficher les détails`}
                            radius={COMPACT_HEIGHT / 2}
                            pressedScale={0.94}
                            transformOrigin="left top"
                            onPress={() => setExpanded(true)}
                            style={styles.compact}
                        >
                            <Animated.View
                                entering={FadeIn.duration(RESIZE_MS)}
                                style={styles.summary}
                            >
                                <Icon
                                    ios={status.ios}
                                    material={status.material}
                                    size={16}
                                    color={statusColor}
                                />
                                <Text
                                    style={[
                                        styles.time,
                                        { color: statusColor },
                                    ]}
                                >
                                    {time}
                                </Text>
                                <Text
                                    style={[
                                        styles.separator,
                                        { color: inkMuted },
                                    ]}
                                >
                                    ·
                                </Text>
                                <Text style={[styles.distance, { color: ink }]}>
                                    {distance}
                                </Text>
                                {offlinePercent && (
                                    <>
                                        <Text
                                            style={[
                                                styles.separator,
                                                { color: inkMuted },
                                            ]}
                                        >
                                            ·
                                        </Text>
                                        <Icon
                                            ios="arrow.down.circle"
                                            material="download"
                                            size={14}
                                            color={inkMuted}
                                        />
                                        <Text
                                            style={[
                                                styles.download,
                                                { color: inkMuted },
                                            ]}
                                        >
                                            {offlinePercent}
                                        </Text>
                                    </>
                                )}
                            </Animated.View>
                        </GlassButton>
                    </View>
                )}
            </Animated.View>
            <HikeLocationBanner />
            {offTrail && (
                <OffTrailBanner
                    distance={offTrail}
                    direction={trailDirection}
                    muted={session.remindersMuted}
                />
            )}
        </>
    );
}

/** How the card tells where the trail's offline map is at, if anywhere. */
const OFFLINE_MAP_TEXT: Record<
    OfflineMapState["status"],
    {
        /** Given the state: the share done, the network waited for. */
        label: (state: OfflineMapState) => string;
        tone: Tone;
        ios: SFSymbol;
        material: AndroidSymbol;
    } | null
> = {
    idle: null,
    absent: {
        label: () => "Carte pas encore disponible hors ligne",
        tone: "muted",
        ios: "icloud.slash",
        material: "cloud_off",
    },
    downloading: {
        label: (state) =>
            state.status === "downloading"
                ? `Carte hors ligne : ${Math.floor(state.percentage)} %`
                : "Carte hors ligne",
        tone: "muted",
        ios: "arrow.down.circle",
        material: "download",
    },
    waiting: {
        label: (state) =>
            state.status === "waiting" && state.network === "wifi"
                ? "Carte hors ligne : en attente du Wi-Fi"
                : "Carte hors ligne : en attente du réseau",
        tone: "muted",
        ios: "wifi",
        material: "wifi",
    },
    ready: {
        label: () => "Carte disponible hors ligne",
        tone: "success",
        ios: "checkmark.circle.fill",
        material: "offline_pin",
    },
    failed: {
        label: () => "Carte hors ligne indisponible",
        tone: "warning",
        ios: "exclamationmark.circle",
        material: "error",
    },
};

/** "au nord-est": where the way back to the route heads, if known. */
function getTrailDirection(tracking: HikeTracking): string | null {
    const { position, rejoinPoint } = tracking;
    if (!position || !rejoinPoint) return null;
    return formatDirection(bearingBetween(position, rejoinPoint));
}

interface OffTrailBannerProps {
    /** "35 m" to the route. */
    distance: string;
    /** "au nord-est": where the route lies, if known. */
    direction: string | null;
    /** The reminders of this detour are off: no button to turn them off. */
    muted: boolean;
}

/**
 * Under the card while the walker is away from the planned route, with how
 * far and which way it lies, and a button turning off the reminders of a
 * long detour: it goes once they rejoin it.
 */
function OffTrailBanner({ distance, direction, muted }: OffTrailBannerProps) {
    const { pressed, pressHandlers } = usePressed();
    const { warning, surface } = useThemeColors();
    const where = direction ? `, sentier ${direction}` : "";
    return (
        <Animated.View
            entering={FadeInUp.duration(RESIZE_MS)}
            exiting={FadeOut.duration(RESIZE_MS)}
            layout={RESIZE}
            style={[
                styles.offTrail,
                {
                    backgroundColor: surface,
                    borderColor: withAlpha(warning, 0.35),
                },
            ]}
        >
            <View
                accessible
                accessibilityRole="alert"
                accessibilityLabel={`Hors tracé, à ${distance} du parcours${where}`}
                style={styles.offTrailInfo}
            >
                <Icon
                    ios="exclamationmark.triangle.fill"
                    material="warning"
                    size={14}
                    color={warning}
                />
                <Text style={[styles.offTrailText, { color: warning }]}>
                    Hors tracé · {distance}
                    {direction && ` · sentier ${direction}`}
                </Text>
            </View>
            {!muted && (
                <Pressable
                    onPress={muteOffTrailReminders}
                    {...pressHandlers}
                    accessibilityRole="button"
                    accessibilityLabel="Ignorer"
                    accessibilityHint="Coupe les rappels jusqu’au retour sur le tracé"
                    hitSlop={OFF_TRAIL_BUTTON_SLOP}
                    style={[
                        styles.offTrailButton,
                        {
                            backgroundColor: withAlpha(
                                warning,
                                pressed ? 0.24 : 0.12,
                            ),
                        },
                    ]}
                >
                    <Text
                        style={[styles.offTrailButtonLabel, { color: warning }]}
                    >
                        Ignorer
                    </Text>
                </Pressable>
            )}
        </Animated.View>
    );
}

/** Reaches the 44 points of a touch target around the small button. */
const OFF_TRAIL_BUTTON_SLOP = (MIN_TOUCH_TARGET - 24) / 2;

/**
 * Thin ring in the hike's color that spreads out from the compact pill and
 * fades, now and then, to catch the eye. Its edges move out rather than
 * scaling, so the gap stays even around the long pill.
 */
function PillPulse({ color }: { color: string }) {
    const reducedMotion = useReducedMotion();
    const pulse = useSharedValue(0);

    useEffect(() => {
        if (reducedMotion) return;
        pulse.set(
            withRepeat(
                withDelay(
                    PULSE_MS / 2,
                    withTiming(1, { duration: PULSE_MS, easing: EASE_OUT }),
                ),
                -1,
            ),
        );
        return () => cancelAnimation(pulse);
    }, [reducedMotion, pulse]);

    const ringStyle = useAnimatedStyle(() => {
        const inset = -PULSE_SPREAD * pulse.get();
        return {
            top: inset,
            right: inset,
            bottom: inset,
            left: inset,
            borderRadius: COMPACT_HEIGHT / 2 - inset,
            // Invisible at rest, between two waves.
            opacity: interpolate(pulse.get(), [0, 0.15, 1], [0, 0.6, 0]),
        };
    });

    if (reducedMotion) return null;
    return (
        <Animated.View
            style={[styles.pulse, { borderColor: color }, ringStyle]}
        />
    );
}

function Stat({
    label,
    value,
    color,
}: {
    label: string;
    value: string;
    color?: string;
}) {
    const { ink, inkMuted } = useGlassColors();
    return (
        <View style={styles.stat}>
            <Text style={[styles.statLabel, { color: inkMuted }]}>{label}</Text>
            <Text style={[styles.statValue, { color: color ?? ink }]}>
                {value}
            </Text>
        </View>
    );
}

/** Stop square joined to the end of the pause button. */
function StopButton({ onPress }: { onPress: () => void }) {
    const { pressed, pressHandlers } = usePressed();
    const { danger } = useThemeColors();
    const { ink } = useGlassColors();
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel="Terminer la randonnée"
            onPress={onPress}
            {...pressHandlers}
            style={[
                styles.action,
                styles.stop,
                { backgroundColor: withAlpha(ink, pressed ? 0.16 : 0.08) },
            ]}
        >
            <View style={[styles.stopSquare, { backgroundColor: danger }]} />
        </Pressable>
    );
}

function ActionButton({
    label,
    tone = "default",
    style,
    onPress,
}: {
    label: string;
    tone?: "default" | "danger";
    style?: StyleProp<ViewStyle>;
    onPress: () => void;
}) {
    const danger = tone === "danger";
    const { pressed, pressHandlers } = usePressed();
    const colors = useThemeColors();
    const { ink } = useGlassColors();
    // A light wash of its own color: red for danger, the glass ink otherwise.
    const color = danger ? colors.danger : ink;
    const fill = danger ? (pressed ? 0.22 : 0.12) : pressed ? 0.16 : 0.08;
    return (
        <Pressable
            accessibilityRole="button"
            onPress={onPress}
            {...pressHandlers}
            style={[
                styles.action,
                { backgroundColor: withAlpha(color, fill) },
                style,
            ]}
        >
            <Text style={[styles.actionLabel, { color }]}>{label}</Text>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    pulse: {
        position: "absolute",
        borderWidth: 1.5,
        pointerEvents: "none",
    },
    compact: {
        height: COMPACT_HEIGHT,
        paddingHorizontal: 14,
        justifyContent: "center",
    },
    expanded: {
        width: EXPANDED_WIDTH,
        padding: 14,
        gap: 10,
    },
    expandedRadius: { borderRadius: 24 },
    summary: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
    },
    time: {
        fontSize: 15,
        fontWeight: "700",
        fontVariant: ["tabular-nums"],
    },
    separator: { fontSize: 15 },
    distance: {
        fontSize: 15,
        fontWeight: "600",
        fontVariant: ["tabular-nums"],
    },
    header: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
    },
    title: {
        flex: 1,
        fontSize: 15,
        fontWeight: "700",
    },
    status: { fontSize: 12, fontWeight: "600", marginTop: -6 },
    stats: { flexDirection: "row", gap: 16 },
    stat: { gap: 2 },
    statLabel: { fontSize: 11 },
    statValue: {
        fontSize: 17,
        fontWeight: "700",
        fontVariant: ["tabular-nums"],
    },
    track: {
        height: 4,
        borderRadius: 2,
        overflow: "hidden",
    },
    progress: { height: 4, borderRadius: 2 },
    note: { fontSize: 11 },
    offlineRow: { flexDirection: "row", alignItems: "center", gap: 4 },
    download: {
        fontSize: 13,
        fontWeight: "600",
        fontVariant: ["tabular-nums"],
    },
    action: {
        alignItems: "center",
        justifyContent: "center",
        paddingVertical: 8,
        borderRadius: 12,
    },
    actionLabel: { fontSize: 14, fontWeight: "600" },
    grow: { flex: 1 },
    actionRow: { flexDirection: "row", gap: 8 },
    joinedRow: { flexDirection: "row", gap: 2 },
    joinedStart: { borderTopRightRadius: 4, borderBottomRightRadius: 4 },
    stop: {
        width: STOP_WIDTH,
        borderTopLeftRadius: 4,
        borderBottomLeftRadius: 4,
    },
    stopSquare: {
        width: 12,
        height: 12,
        borderRadius: 2,
    },
    offTrail: {
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        marginTop: 8,
        paddingLeft: 12,
        paddingRight: 6,
        paddingVertical: 4,
        minHeight: 32,
        borderRadius: 14,
        borderWidth: 1,
    },
    offTrailInfo: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        flexShrink: 1,
    },
    offTrailText: {
        flexShrink: 1,
        fontSize: 13,
        fontWeight: "600",
        fontVariant: ["tabular-nums"],
    },
    offTrailButton: {
        height: 24,
        justifyContent: "center",
        paddingHorizontal: 10,
        borderRadius: 12,
    },
    offTrailButtonLabel: { fontSize: 13, fontWeight: "600" },
    confirm: { gap: 8 },
    confirmText: { fontSize: 13, fontWeight: "600" },
});
