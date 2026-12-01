import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { setAnonymous, useSessionStore } from "@/store/session";

import { RegisterScreen } from "./register-screen";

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

describe("RegisterScreen", () => {
    beforeEach(() => {
        setAnonymous();
        mockPush.mockClear();
    });

    it("asks for a name and a long enough password", async () => {
        render(<RegisterScreen />);
        fill("E-mail", "camille@example.com");
        fill("Mot de passe", "short");
        await submit("Créer mon compte");
        expect(screen.getByText("Nom requis")).toBeTruthy();
        expect(screen.getByText("8 caractères minimum")).toBeTruthy();
        expect(useSessionStore.getState().status).toBe("anonymous");
    });

    it("creates the account and signs in", async () => {
        render(<RegisterScreen />);
        fill("Nom", "Camille Rey");
        fill("E-mail", "camille@example.com");
        fill("Mot de passe", "correct-horse");
        await submit("Créer mon compte");
        expect(useSessionStore.getState()).toMatchObject({
            status: "authenticated",
            user: { displayName: "Camille Rey" },
        });
    });

    it("links to the sign in", () => {
        render(<RegisterScreen />);
        fireEvent.press(screen.getByRole("link"));
        expect(mockPush).toHaveBeenCalledWith("/login");
    });
});
