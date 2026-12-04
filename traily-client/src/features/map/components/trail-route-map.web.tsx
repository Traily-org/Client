import "maplibre-gl/dist/maplibre-gl.css";

import {
    Map,
    type Map as MapLibreMap,
    Marker,
    type PositionAnchor,
    type StyleSpecification,
} from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { StyleSheet, Text, View } from "react-native";

import { useThemeColors } from "@/hooks/use-theme-colors";

import { MapLegalNotices } from "./map-legal-notices";
import { PhotoPinMarker, ROUTE_MAP_PADDING } from "./photo-pin-marker";
import { RouteEndMarker, RouteStartMarker } from "./route-end-marker";
import { setupMapLibreForWeb } from "./setup-maplibre-web";
import { useMapMode } from "../hooks/use-map-mode";
import { getBounds } from "@/utils/bounds";
import { getMapStyle, SHOW_MAPTILER_LEGAL_NOTICES } from "../style/map-styles";
import type { PhotoPin, TrailRouteMapProps } from "../types";

/**
 * A maplibre-gl marker element, and what to portal into it: a route end,
 * or a photo pin. Rendered from the slots so a pin always calls the latest
 * `onPressPin` without rebuilding the map.
 */
interface MarkerSlot {
    key: string;
    element: HTMLElement;
    marker: "start" | "end" | PhotoPin;
}

/**
 * Map of a route, framed on the whole line, with photo pins along it.
 * Interactive, it zooms in and pans, but never zooms out past that framing,
 * nor pans out of it; otherwise it is a still view. No rotation or tilt.
 */
export function TrailRouteMap({
    route,
    color,
    pins = [],
    onPressPin,
    interactive = true,
    safeArea,
}: TrailRouteMapProps) {
    const colors = useThemeColors();
    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<MapLibreMap | null>(null);
    const mode = useMapMode();
    const [failed, setFailed] = useState(false);
    const [slots, setSlots] = useState<MarkerSlot[]>([]);

    useEffect(() => {
        setupMapLibreForWeb();
        if (!containerRef.current) return;

        const map = new Map({
            container: containerRef.current,
            style: { version: 8, sources: {}, layers: [] },
            bounds: getBounds([...route, ...pins.map((pin) => pin.lngLat)]),
            fitBoundsOptions: {
                padding: {
                    ...ROUTE_MAP_PADDING,
                    top: ROUTE_MAP_PADDING.top + (safeArea?.top ?? 0),
                    bottom: ROUTE_MAP_PADDING.bottom + (safeArea?.bottom ?? 0),
                },
            },
            interactive,
            dragRotate: false,
            pitchWithRotate: false,
            touchPitch: false,
            keyboard: false,
            attributionControl: false,
        });
        map.touchZoomRotate.disableRotation();
        // The framing above is the widest view: zoom in and pan inside it.
        map.setMinZoom(map.getZoom());
        map.setMaxBounds(map.getBounds());
        mapRef.current = map;

        const items: {
            key: string;
            lngLat: [number, number];
            anchor: PositionAnchor;
            marker: MarkerSlot["marker"];
        }[] = [
            ...pins.map((pin) => ({
                key: pin.id,
                lngLat: pin.lngLat,
                anchor: "bottom" as const,
                marker: pin,
            })),
            {
                key: "start",
                lngLat: route[0],
                anchor: "center",
                marker: "start",
            },
            {
                key: "end",
                lngLat: route[route.length - 1],
                anchor: "center",
                marker: "end",
            },
        ];
        // Later markers are drawn on top: the route ends stay above the pins.
        const markers = items.map((item) => {
            const element = document.createElement("div");
            new Marker({ element, anchor: item.anchor })
                .setLngLat(item.lngLat)
                .addTo(map);
            return { key: item.key, element, marker: item.marker };
        });
        // The marker elements only exist once maplibre-gl has created them.
        setSlots(markers);

        return () => {
            mapRef.current = null;
            setSlots([]);
            map.remove();
        };
    }, [route, pins, interactive, safeArea?.top, safeArea?.bottom]);

    useEffect(() => {
        let cancelled = false;
        getMapStyle(mode, route, color).then(
            (style) => {
                if (cancelled) return;
                setFailed(false);
                mapRef.current?.setStyle(style as StyleSpecification);
            },
            () => {
                if (!cancelled) setFailed(true);
            },
        );
        return () => {
            cancelled = true;
        };
    }, [mode, route, color]);

    return (
        <View
            style={[styles.container, { backgroundColor: colors.placeholder }]}
        >
            <div ref={containerRef} style={{ display: "flex", flex: 1 }} />
            {slots.map(({ key, element, marker }) =>
                createPortal(
                    marker === "start" ? (
                        <RouteStartMarker color={color} />
                    ) : marker === "end" ? (
                        <RouteEndMarker color={color} />
                    ) : (
                        <PhotoPinMarker
                            photoUrl={marker.photoUrl}
                            label={marker.label}
                            onPress={
                                interactive && onPressPin
                                    ? () => onPressPin(marker.id)
                                    : undefined
                            }
                        />
                    ),
                    element,
                    key,
                ),
            )}
            {failed && (
                <View style={[StyleSheet.absoluteFill, styles.placeholder]}>
                    <Text
                        style={[
                            styles.error,
                            { color: colors["foreground-muted"] },
                        ]}
                    >
                        Carte indisponible
                    </Text>
                </View>
            )}
            {SHOW_MAPTILER_LEGAL_NOTICES && (
                <MapLegalNotices safeArea={false} />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    placeholder: { alignItems: "center", justifyContent: "center" },
    error: { fontSize: 14 },
});
