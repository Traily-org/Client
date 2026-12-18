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

// The real session service, auth API and HTTP client, on a fake server
// that answers /auth/* like the backend.
jest.mock("../instance", () => {
    const { createFakeAuthSession } = jest.requireActual(
        "../testing/fake-auth-server",
    );
    return {
        session: createFakeAuthSession({
            "camille@example.com": {
                password: "correct-horse",
                name: "Camille",
            },
        }),
    };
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

    it("gives the e2e tests a handle on each field", () => {
        render(<LoginScreen />);
        expect(screen.getByTestId("login-email")).toBe(
            screen.getByLabelText("E-mail"),
        );
        expect(screen.getByTestId("login-password")).toBe(
            screen.getByLabelText("Mot de passe"),
        );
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
