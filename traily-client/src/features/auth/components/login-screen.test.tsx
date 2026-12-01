import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { setAnonymous, useSessionStore } from "@/store/session";

import { LoginScreen } from "./login-screen";

const mockPush = jest.fn();
jest.mock("expo-router", () => {
    const { createElement } = jest.requireActual("react");
    const { Text } = jest.requireActual("react-native");
    return {
        Link: ({ href, children }: { href: string; children: ReactNode }) =>
            createElement(
                Text,
                { accessibilityRole: "link", onPress: () => mockPush(href) },
                children,
            ),
    };
});

// The real session service, on the in-memory API the app uses until the
// backend ships /auth/*, with tokens kept in memory instead of SecureStore.
jest.mock("../instance", () => {
    const { createSessionService } = jest.requireActual("../session");
    const { createMockAuthApi } = jest.requireActual("../mock");
    let stored: unknown = null;
    const tokens = {
        get: async () => stored,
        set: async (value: unknown) => {
            stored = value;
        },
        clear: async () => {
            stored = null;
        },
    };
    return { session: createSessionService(createMockAuthApi(), tokens) };
});

function fill(label: string, value: string) {
    fireEvent.changeText(screen.getByLabelText(label), value);
}

async function submit(label: string) {
    await act(async () => {
        fireEvent.press(screen.getByRole("button", { name: label }));
    });
}

describe("LoginScreen", () => {
    beforeEach(() => {
        setAnonymous();
        mockPush.mockClear();
    });

    it("points out the invalid fields without signing in", async () => {
        render(<LoginScreen />);
        fill("E-mail", "camille");
        await submit("Se connecter");
        expect(screen.getByText("Adresse e-mail invalide")).toBeTruthy();
        expect(screen.getByText("Mot de passe requis")).toBeTruthy();
        expect(useSessionStore.getState().status).toBe("anonymous");
    });

    it("signs in with valid credentials", async () => {
        render(<LoginScreen />);
        fill("E-mail", "camille@example.com");
        fill("Mot de passe", "correct-horse");
        await submit("Se connecter");
        expect(useSessionStore.getState()).toMatchObject({
            status: "authenticated",
            user: { email: "camille@example.com" },
        });
    });

    it("explains a refused sign in", async () => {
        render(<LoginScreen />);
        fill("E-mail", "camille@example.com");
        fill("Mot de passe", "short");
        await submit("Se connecter");
        expect(screen.getByRole("alert")).toHaveTextContent(
            "E-mail ou mot de passe incorrect",
        );
        expect(useSessionStore.getState().status).toBe("anonymous");
    });

    it("links to the sign up", () => {
        render(<LoginScreen />);
        fireEvent.press(screen.getByRole("link", { name: /Créer un compte/ }));
        expect(mockPush).toHaveBeenCalledWith("/register");
    });
});
