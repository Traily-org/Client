import {
    fireEvent,
    render,
    renderHook,
    screen,
    waitFor,
    within,
} from "@testing-library/react-native";
import type { ReactElement } from "react";

import {
    setSimulationScenario,
    useSimulationScenario,
} from "@/features/hike-session";
import { setMapMode, useMapMode } from "@/features/map";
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

// Renders the screen, and the shared settings as the rest of the app reads
// them through their hooks. The screen renders last, so `screen` is it.
function renderSettings() {
    const shared = renderHook(() => ({
        mapMode: useMapMode(),
        theme: useThemePreference(),
        scenario: useSimulationScenario(),
    }));
    render(<SettingsScreen />);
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
        setMapMode("trail");
        setThemePreference("system");
        setSimulationScenario("follow");
    });

    it("changes the map background shared with the map", () => {
        const current = renderSettings();
        expect(radio("Fond de carte", "Sentier", true)).toBeTruthy();
        choose("Fond de carte", "Relief");
        expect(current().mapMode).toBe("topo");
        expect(radio("Fond de carte", "Relief", true)).toBeTruthy();
        expect(radio("Fond de carte", "Sentier", false)).toBeTruthy();
    });

    it("changes the theme and the simulated route", () => {
        const current = renderSettings();
        choose("Thème", "Sombre");
        expect(current().theme).toBe("dark");
        choose("Parcours simulé", "Détour");
        expect(current().scenario).toBe("detour");
    });

    it("greys out the settings that aren't wired yet", () => {
        renderSettings();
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

    it("opens the linked pages", () => {
        renderSettings();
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

    it("signs the user out", async () => {
        setAuthenticated({
            id: "u1",
            email: "camille@example.com",
            username: null,
            displayName: "Camille",
            avatarUrl: null,
        });
        renderSettings();
        fireEvent.press(screen.getByRole("button", { name: "Se déconnecter" }));
        await waitFor(() =>
            expect(useSessionStore.getState().status).toBe("anonymous"),
        );
    });
});
