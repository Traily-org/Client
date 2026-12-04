import { useLocalSearchParams, useRouter } from "expo-router";

import { TrailFullMap } from "@/features/trails";

// Route of a trail on the whole screen, opened by touching the map of its
// sheet (from the home map or the search).
export default function TrailMapScreen() {
    const { trailId } = useLocalSearchParams<{ trailId: string }>();
    const router = useRouter();

    return (
        <TrailFullMap
            trailId={trailId}
            onClose={() => {
                if (router.canGoBack()) router.back();
                else router.replace("/");
            }}
        />
    );
}
