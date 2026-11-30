import { ApiError } from "@/lib/api/client";

/** French, user-facing message for an auth failure. */
export function authErrorMessage(err: unknown): string {
    if (!(err instanceof ApiError)) return "Une erreur inattendue est survenue";
    switch (err.code) {
        case "UNAUTHORIZED":
            return "E-mail ou mot de passe incorrect";
        case "CONFLICT":
            return "Un compte existe déjà avec cet e-mail";
        case "RATE_LIMITED":
            return "Trop de tentatives, réessayez dans quelques minutes";
        case "ACCOUNT_BANNED":
            return bannedMessage(err.message);
        case "network_error":
        case "timeout":
            return "Impossible de joindre le serveur, vérifiez votre connexion";
        default:
            return "Une erreur est survenue, réessayez";
    }
}

// The API tells why in English: "account banned until <RFC 3339 date>",
// "account permanently banned" or "this email address is banned".
const BANNED_UNTIL = /until (\S+)$/;

/** French message for an ACCOUNT_BANNED error, from the API's message. */
function bannedMessage(apiMessage: string): string {
    const until = BANNED_UNTIL.exec(apiMessage)?.[1];
    if (until) {
        const date = new Date(until);
        if (!Number.isNaN(date.getTime())) {
            const day = date.toLocaleDateString("fr-FR", {
                day: "numeric",
                month: "long",
                year: "numeric",
            });
            return `Ce compte est suspendu jusqu'au ${day}`;
        }
    }
    if (apiMessage.includes("email")) {
        return "Cette adresse e-mail ne peut pas être utilisée";
    }
    if (apiMessage.includes("permanently")) {
        return "Ce compte est suspendu définitivement";
    }
    return "Ce compte est suspendu";
}
