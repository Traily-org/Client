import type { User } from "@/types/user";

export type { User };

export interface LoginInput {
    email: string;
    password: string;
}

export interface RegisterInput extends LoginInput {
    name: string;
}

export interface AuthResult {
    user: User;
    accessToken: string;
    refreshToken: string;
}

/** What the session needs from the auth endpoints. */
export interface AuthApi {
    login(input: LoginInput): Promise<AuthResult>;
    register(input: RegisterInput): Promise<AuthResult>;
    /** Revokes the refresh token server-side. */
    logout(refreshToken: string): Promise<void>;
    me(): Promise<User>;
}
