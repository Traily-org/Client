import { Image } from "expo-image";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { PhotoViewer, type ViewedPhoto } from "@/components/photo-viewer";

import {
    describeIdentification,
    displayName,
    otherProposals,
    percent,
} from "../services/describe-identification";
import type { SentPhoto } from "../services/photo-api";

interface IdentificationCardProps {
    sent: SentPhoto;
}

/** A sent photo with what the AI found: lead species, confidence, other leads. */
export function IdentificationCard({ sent }: IdentificationCardProps) {
    const [viewed, setViewed] = useState<ViewedPhoto | null>(null);
    const { identification } = sent;
    const lead = identification?.abstained
        ? identification.alternatives[0]
        : undefined;

    let title = "Identification indisponible";
    let latin: string | null = null;
    let detail: string | null = null;
    if (identification && !identification.abstained && identification.species) {
        title = displayName(identification.species, identification.common_name);
        latin = identification.species;
        detail = percent(identification.confidence);
    } else if (identification) {
        title = "Non reconnue";
        latin = lead?.species ?? null;
        detail = lead
            ? `Piste : ${displayName(lead.species, lead.common_name)} (${percent(lead.score)})`
            : null;
    }
    const others = otherProposals(identification);

    return (
        <View className="flex-row gap-3 border-t border-separator px-4 py-3">
            <Pressable
                accessibilityRole="imagebutton"
                accessibilityLabel="Agrandir la photo"
                onPress={() =>
                    setViewed({
                        url: sent.photoUri,
                        caption: describeIdentification(identification),
                    })
                }
            >
                <Image
                    source={{ uri: sent.photoUri }}
                    style={{ width: 72, height: 72, borderRadius: 12 }}
                    contentFit="cover"
                />
            </Pressable>
            <View className="flex-1 gap-0.5">
                <Text className="text-base font-semibold text-foreground">
                    {title}
                </Text>
                {latin && (
                    <Text className="text-sm italic text-foreground-muted">
                        {latin}
                    </Text>
                )}
                {detail && (
                    <Text className="text-sm text-foreground">{detail}</Text>
                )}
                {others.length > 0 && (
                    <Text className="text-sm text-foreground-muted">
                        Autres pistes :{" "}
                        {others
                            .map(
                                (p) =>
                                    `${displayName(p.species, p.common_name)} · ${percent(p.score)}`,
                            )
                            .join(", ")}
                    </Text>
                )}
            </View>
            <PhotoViewer photo={viewed} onClose={() => setViewed(null)} />
        </View>
    );
}
