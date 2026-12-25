import {
    act,
    fireEvent,
    render,
    renderHook,
    screen,
    waitFor,
    within,
} from "@testing-library/react-native";
import * as Mapbox from "@rnmapbox/maps";
import type { ReactElement } from "react";
import { Alert, Linking, Platform } from "react-native";

import {
    setSimulationScenario,
    useSimulationScenario,
} from "@/features/hike-session";
import {
    setMapMode,
    setMapThreeD,
    setOfflineMapType,
    setOfflineNetwork,
    useMapMode,
    useMapThreeD,
    useOfflineMapType,
    useOfflineNetwork,
} from "@/features/map";
import {
    setBatterySaverPreference,
    useBatterySaverPreference,
} from "@/hooks/use-battery-saver";
import {
    setThemePreference,
    useThemePreference,
} from "@/hooks/use-theme-preference";
import { setAuthenticated, useSessionStore } from "@/store/session";

import { SettingsScreen } from "./settings-screen";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
    // `asChild`: the row itself navigates on press.
    Link: ({ href, children }: { href: string; children: ReactElement }) =>
        jest
            .requireActual<typeof import("react")>("react")
            .cloneElement(children as ReactElement<{ onPress?: () => void }>, {
                onPress: () => mockPush(href),
            }),
}));

interface MapboxMock {
    mock: {
        packs: Map<string, unknown>;
        addPack: (name: string, metadata?: Record<string, unknown>) => void;
    };
    offlineManager: { deletePack: jest.Mock };
}
// The manual mock in __mocks__/ adds `mock` to the package (see there).
const mapbox = Mapbox as unknown as MapboxMock;

// Renders the screen, and the shared settings as the rest of the app reads
// them through their hooks. The screen renders last, so `screen` is it.
// Waits for the offline maps to be measured.
async function renderSettings() {
    const shared = renderHook(() => ({
        mapMode: useMapMode(),
        threeD: useMapThreeD(),
        batterySaver: useBatterySaverPreference(),
        offlineType: useOfflineMapType(),
        offlineNetwork: useOfflineNetwork(),
        theme: useThemePreference(),
        scenario: useSimulationScenario(),
    }));
    render(<SettingsScreen />);
    await screen.findByLabelText(/^Espace utilisé, (Aucune carte|\d)/);
    return () => shared.result.current;
}

// The group's View isn't focusable on its own: found by its label.
function radio(group: string, option: string, checked?: boolean) {
    return within(screen.getByLabelText(group)).getByRole("radio", {
        name: option,
        ...(checked === undefined ? {} : { checked }),
    });
}

function choose(group: string, option: string) {
    fireEvent.press(radio(group, option));
}

describe("SettingsScreen", () => {
    beforeEach(() => {
        mockPush.mockClear();
        setMapMode("satellite");
        setThemePreference("system");
        setSimulationScenario("follow");
        setMapThreeD(true);
        setBatterySaverPreference("off");
        setOfflineNetwork("wifi");
        setOfflineMapType("topo");
        mapbox.mock.packs.clear();
    });
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it("changes the map background shared with the map", async () => {
        const current = await renderSettings();
        expect(radio("Fond de carte", "Satellite", true)).toBeTruthy();
        choose("Fond de carte", "Relief");
        expect(current().mapMode).toBe("topo");
        expect(radio("Fond de carte", "Relief", true)).toBeTruthy();
        expect(radio("Fond de carte", "Satellite", false)).toBeTruthy();
    });

    it("changes the theme and the simulated route", async () => {
        const current = await renderSettings();
        choose("Thème", "Sombre");
        expect(current().theme).toBe("dark");
        choose("Parcours simulé", "Détour");
        expect(current().scenario).toBe("detour");
    });

    it("greys out the settings that aren't wired yet", async () => {
        await renderSettings();
        expect(
            screen.getByRole("switch", {
                name: "Notifications, Bientôt disponible",
                disabled: true,
            }),
        ).toBeTruthy();
        expect(
            screen.getByRole("radio", { name: "Public", disabled: true }),
        ).toBeTruthy();
    });

    it("opens the linked pages", async () => {
        await renderSettings();
        fireEvent.press(
            screen.getByRole("button", { name: /^Modifier mes informations/ }),
        );
        fireEvent.press(screen.getByRole("button", { name: /^Crédits/ }));
        fireEvent.press(
            screen.getByRole("button", { name: "Revoir l’onboarding éthique" }),
        );
        expect(mockPush.mock.calls).toEqual([
            ["/settings/personal-info"],
            ["/settings/credits"],
            ["/settings/onboarding"],
        ]);
    });

    it("tells that the battery saver also spares the GPS", async () => {
        await renderSettings();
        expect(screen.getByText(/GPS moins précis/)).toBeTruthy();
        choose("Économie de batterie", "Activée");
        expect(radio("Économie de batterie", "Activée", true)).toBeTruthy();
    });

    it("leads to the battery settings of an Android phone", async () => {
        const openSettings = jest
            .spyOn(Linking, "openSettings")
            .mockResolvedValue();
        const label = /^Enregistrement écran verrouillé/;
        await renderSettings();
        expect(screen.queryByRole("button", { name: label })).toBeNull();
        screen.unmount();

        jest.replaceProperty(Platform, "OS", "android");
        await renderSettings();
        fireEvent.press(screen.getByRole("button", { name: label }));
        expect(openSettings).toHaveBeenCalled();
    });

    it("signs the user out", async () => {
        setAuthenticated({
            id: "u1",
            email: "camille@example.com",
            username: null,
            displayName: "Camille",
            avatarUrl: null,
        });
        await renderSettings();
        fireEvent.press(screen.getByRole("button", { name: "Se déconnecter" }));
        await waitFor(() =>
            expect(useSessionStore.getState().status).toBe("anonymous"),
        );
    });

    it("turns the 3D off, and greys the map choices while saving battery", async () => {
        const current = await renderSettings();
        fireEvent(
            screen.getByRole("switch", { name: /^Relief 3D/ }),
            "valueChange",
            false,
        );
        expect(current().threeD).toBe(false);

        choose("Économie de batterie", "Activée");
        expect(current().batterySaver).toBe("on");
        // The battery saver imposes the relief map, flat.
        expect(radio("Fond de carte", "Relief", true)).toBeTruthy();
    });

    it("picks the base map and the network of the offline maps", async () => {
        const current = await renderSettings();
        choose("Fond téléchargé", "Satellite");
        expect(current().offlineType).toBe("satellite");
        choose("Réseau", "Wi-Fi et données mobiles");
        expect(current().offlineNetwork).toBe("any");
    });

    it("shows the room the offline maps take, and deletes them once confirmed", async () => {
        mapbox.mock.addPack("trail-v4-semnoz-topo", { trailId: "semnoz" });
        mapbox.mock.addPack("trail-v4-semnoz-relief", { trailId: "semnoz" });
        const alert = jest.spyOn(Alert, "alert");
        await renderSettings();
        expect(
            screen.getByLabelText(/^Espace utilisé, 1 sentier/),
        ).toBeTruthy();

        fireEvent.press(
            screen.getByRole("button", {
                name: "Supprimer les cartes hors ligne",
            }),
        );
        const buttons = alert.mock.calls[0]?.[2] ?? [];
        await act(async () => {
            buttons.find((button) => button.text === "Supprimer")?.onPress?.();
        });

        expect(mapbox.offlineManager.deletePack).toHaveBeenCalledTimes(2);
        expect(
            await screen.findByLabelText(/^Espace utilisé, Aucune carte/),
        ).toBeTruthy();
    });
});
