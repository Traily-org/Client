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
import {
    GlassSurface,
    ON_GLASS,
    ON_GLASS_MUTED,
} from "@/components/glass-surface";
import { Icon } from "@/components/icon";
import {
    type OfflineMapState,
    openOfflineOffer,
    useOfflineMapState,
} from "@/features/map";
import { MIN_TOUCH_TARGET } from "@/constants/accessibility";
import { EASE_OUT, ENTER_DURATION } from "@/constants/motion";
import { mapOverlayColors, withAlpha } from "@/constants/theme-colors";
import { usePressed } from "@/hooks/use-pressed";

import { useHikeProgress, useHikeSession } from "../hooks/use-hike-session";
import {
    formatDirection,
    formatDistanceKm,
    formatDistanceM,
    formatElapsed,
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

const EXPANDED_WIDTH = 270;
const COMPACT_HEIGHT = 40;
const STOP_WIDTH = 44;
const DANGER = mapOverlayColors.danger;
const WARNING = mapOverlayColors.warning;
const RESIZE_MS = 240;
const PULSE_MS = 1800;
/** How far the pulse ring spreads around the pill. */
const PULSE_SPREAD = 7;
// Orange of the Démarrer button: the pill pulses towards it before the start.
const ACCENT = mapOverlayColors.accent;

// The time turns amber while paused, so a glance tells whether it counts.
const STATUS: Record<
    HikeStatus,
    { label: string; color: string; ios: SFSymbol; material: AndroidSymbol }
> = {
    running: {
        label: "En cours",
        color: mapOverlayColors.success,
        ios: "figure.walk",
        material: "directions_walk",
    },
    paused: {
        label: "En pause",
        color: mapOverlayColors.warning,
        ios: "pause.fill",
        material: "pause",
    },
    idle: {
        label: "Prête à partir",
        color: ON_GLASS_MUTED,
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
    const router = useRouter();
    const [expanded, setExpanded] = useState(false);
    const [confirmingEnd, setConfirmingEnd] = useState(false);
    const offlineMapState = useOfflineMapState();

    const trail = session.trail;
    if (!trail) return null;

    function handleEnd() {
        setConfirmingEnd(false);
        setExpanded(false);
        endHike();
        router.push("/hike-summary");
    }

    const status = STATUS[session.status];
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
                                color={status.color}
                            />
                            <Text style={styles.title} numberOfLines={2}>
                                {trail.name}
                            </Text>
                            <Icon
                                ios="chevron.up"
                                material="expand_less"
                                size={16}
                                color={ON_GLASS_MUTED}
                            />
                        </Pressable>
                        <Text style={[styles.status, { color: status.color }]}>
                            {status.label}
                        </Text>

                        <View style={styles.stats}>
                            <Stat
                                label="Temps"
                                value={time}
                                color={status.color}
                            />
                            <Stat label="Parcouru" value={distance} />
                            <Stat
                                label="Restant"
                                value={formatDistanceKm(
                                    trail.distanceKm * (1 - progressShare),
                                )}
                            />
                        </View>

                        <View style={styles.track}>
                            <View
                                style={[
                                    styles.progress,
                                    {
                                        width: `${progressShare * 100}%`,
                                        backgroundColor: status.color,
                                    },
                                ]}
                            />
                        </View>
                        <Text style={styles.note}>
                            Parcours : {formatDistanceKm(trail.distanceKm)} ·{" "}
                            {trail.elevationGainM} m D+
                        </Text>
                        {offlineMap && (
                            <View style={styles.offlineRow}>
                                <Icon
                                    ios={offlineMap.ios}
                                    material={offlineMap.material}
                                    size={13}
                                    color={offlineMap.color}
                                />
                                <Text style={styles.note}>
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
                                    <Text style={styles.confirmText}>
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
                                <Text style={styles.note}>
                                    Appuie sur Démarrer pour lancer le chrono.
                                </Text>
                                <ActionButton
                                    label="Retirer ce sentier"
                                    onPress={clearHikeTrail}
                                />
                            </>
                        )}
                        {/* TODO(gps): drop once the fixes come from the GPS. */}
                        <Text style={styles.note}>
                            Position simulée, GPS à venir.
                        </Text>
                    </Animated.View>
                ) : (
                    <View>
                        {/* Still while paused: nothing is going on. */}
                        {session.status !== "paused" && (
                            <PillPulse
                                color={
                                    session.status === "idle"
                                        ? ACCENT
                                        : status.color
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
                                    color={status.color}
                                />
                                <Text
                                    style={[
                                        styles.time,
                                        { color: status.color },
                                    ]}
                                >
                                    {time}
                                </Text>
                                <Text style={styles.separator}>·</Text>
                                <Text style={styles.distance}>{distance}</Text>
                                {offlinePercent && (
                                    <>
                                        <Text style={styles.separator}>·</Text>
                                        <Icon
                                            ios="arrow.down.circle"
                                            material="download"
                                            size={14}
                                            color={ON_GLASS_MUTED}
                                        />
                                        <Text style={styles.download}>
                                            {offlinePercent}
                                        </Text>
                                    </>
                                )}
                            </Animated.View>
                        </GlassButton>
                    </View>
                )}
            </Animated.View>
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
        color: string;
        ios: SFSymbol;
        material: AndroidSymbol;
    } | null
> = {
    idle: null,
    absent: {
        label: () => "Carte pas encore disponible hors ligne",
        color: ON_GLASS_MUTED,
        ios: "icloud.slash",
        material: "cloud_off",
    },
    downloading: {
        label: (state) =>
            state.status === "downloading"
                ? `Carte hors ligne : ${Math.floor(state.percentage)} %`
                : "Carte hors ligne",
        color: ON_GLASS_MUTED,
        ios: "arrow.down.circle",
        material: "download",
    },
    waiting: {
        label: (state) =>
            state.status === "waiting" && state.network === "wifi"
                ? "Carte hors ligne : en attente du Wi-Fi"
                : "Carte hors ligne : en attente du réseau",
        color: ON_GLASS_MUTED,
        ios: "wifi",
        material: "wifi",
    },
    ready: {
        label: () => "Carte disponible hors ligne",
        color: mapOverlayColors.success,
        ios: "checkmark.circle.fill",
        material: "offline_pin",
    },
    failed: {
        label: () => "Carte hors ligne indisponible",
        color: WARNING,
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
    const where = direction ? `, sentier ${direction}` : "";
    return (
        <Animated.View
            entering={FadeInUp.duration(RESIZE_MS)}
            exiting={FadeOut.duration(RESIZE_MS)}
            layout={RESIZE}
            style={styles.offTrail}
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
                    color={WARNING}
                />
                <Text style={styles.offTrailText}>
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
                        pressed && styles.offTrailButtonPressed,
                    ]}
                >
                    <Text style={styles.offTrailButtonLabel}>Ignorer</Text>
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
    color = ON_GLASS,
}: {
    label: string;
    value: string;
    color?: string;
}) {
    return (
        <View style={styles.stat}>
            <Text style={styles.statLabel}>{label}</Text>
            <Text style={[styles.statValue, { color }]}>{value}</Text>
        </View>
    );
}

/** Stop square joined to the end of the pause button. */
function StopButton({ onPress }: { onPress: () => void }) {
    const { pressed, pressHandlers } = usePressed();
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel="Terminer la randonnée"
            onPress={onPress}
            {...pressHandlers}
            style={[
                styles.action,
                styles.stop,
                pressed && styles.actionPressed,
            ]}
        >
            <View style={styles.stopSquare} />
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
    return (
        <Pressable
            accessibilityRole="button"
            onPress={onPress}
            {...pressHandlers}
            style={[
                styles.action,
                danger && styles.dangerAction,
                pressed &&
                    (danger ? styles.dangerPressed : styles.actionPressed),
                style,
            ]}
        >
            <Text style={[styles.actionLabel, danger && styles.dangerLabel]}>
                {label}
            </Text>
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
    separator: { fontSize: 15, color: ON_GLASS_MUTED },
    distance: {
        fontSize: 15,
        fontWeight: "600",
        color: ON_GLASS,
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
        color: ON_GLASS,
    },
    status: { fontSize: 12, fontWeight: "600", marginTop: -6 },
    stats: { flexDirection: "row", gap: 16 },
    stat: { gap: 2 },
    statLabel: { fontSize: 11, color: ON_GLASS_MUTED },
    statValue: {
        fontSize: 17,
        fontWeight: "700",
        fontVariant: ["tabular-nums"],
    },
    track: {
        height: 4,
        borderRadius: 2,
        backgroundColor: withAlpha(mapOverlayColors.foreground, 0.1),
        overflow: "hidden",
    },
    progress: { height: 4, borderRadius: 2 },
    note: { fontSize: 11, color: ON_GLASS_MUTED },
    offlineRow: { flexDirection: "row", alignItems: "center", gap: 4 },
    download: {
        fontSize: 13,
        fontWeight: "600",
        color: ON_GLASS_MUTED,
        fontVariant: ["tabular-nums"],
    },
    action: {
        alignItems: "center",
        justifyContent: "center",
        paddingVertical: 8,
        borderRadius: 12,
        backgroundColor: withAlpha(mapOverlayColors.foreground, 0.08),
    },
    actionPressed: {
        backgroundColor: withAlpha(mapOverlayColors.foreground, 0.16),
    },
    actionLabel: { fontSize: 14, fontWeight: "600", color: ON_GLASS },
    dangerAction: { backgroundColor: withAlpha(DANGER, 0.12) },
    dangerPressed: { backgroundColor: withAlpha(DANGER, 0.22) },
    dangerLabel: { color: DANGER },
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
        backgroundColor: DANGER,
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
        backgroundColor: mapOverlayColors.surface,
        borderWidth: 1,
        borderColor: withAlpha(WARNING, 0.35),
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
        color: WARNING,
        fontVariant: ["tabular-nums"],
    },
    offTrailButton: {
        height: 24,
        justifyContent: "center",
        paddingHorizontal: 10,
        borderRadius: 12,
        backgroundColor: withAlpha(WARNING, 0.12),
    },
    offTrailButtonPressed: { backgroundColor: withAlpha(WARNING, 0.24) },
    offTrailButtonLabel: { fontSize: 13, fontWeight: "600", color: WARNING },
    confirm: { gap: 8 },
    confirmText: { fontSize: 13, fontWeight: "600", color: ON_GLASS },
});
