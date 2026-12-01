# Couche API (`src/lib/api`)

Client HTTP de l'API Go, partagé par toutes les features (TRA-129, complété par TRA-128). Le mobile ne parle qu'à cette API.

## Ce que fait le client (`client.ts`)

- Base `EXPO_PUBLIC_API_URL`, timeout `API_TIMEOUT_MS` (15 s) surchargeable par requête (`timeoutMs`).
- Décode l'enveloppe : `{ data }` est renvoyé, `{ error: { code, message } }` devient une `ApiError`.
- Injecte `Authorization: Bearer <access token>` (sauf `auth: false`). `headers` ajoute des en-têtes, sans jamais remplacer `Authorization`. Sur le build web, le CORS du backend n'autorise que `Authorization` et `Content-Type` (et expose `Retry-After`) : un nouvel en-tête doit d'abord y être autorisé.
- Ne journalise rien. Aucun token ne doit apparaître dans un log ni dans un message d'erreur (`no-token-leak.test.ts`).

## Erreurs (`errors.ts`)

- `ApiError` : `status`, `code`, `message`, `retryAfterMs` (délai demandé par un 429, en ms) et `retryable`.
- `code` vaut un code du backend (`API_ERROR_CODES` : `VALIDATION_ERROR`, `UNAUTHORIZED`, `ACCOUNT_BANNED`, `RATE_LIMITED`…) ou un code client : `timeout`, `network_error` (statut 0), `http_error` (réponse sans enveloppe).
- `retryable` est vrai pour le statut 0, les 5xx et le 429 : la même requête peut réussir plus tard. C'est le critère prévu pour la file d'actions hors ligne (TRA-130). Les autres erreurs sont définitives.
- `isApiError(err, code?)` pour tester une erreur.

## Refresh sur 401

- Les 401 simultanés partagent un seul appel à `/auth/refresh`.
- Une requête dont le token a déjà été renouvelé par une autre retente directement, sans nouveau refresh : le backend fait tourner le refresh token à chaque appel, et présenter un token déjà utilisé révoque toutes les sessions.
- Refresh refusé (4xx, réponse illisible, aucun token) : tokens effacés, `onSessionExpired` (la session passe à anonyme), l'appelant reçoit le 401.
- Refresh injoignable (timeout, réseau, 5xx, 429) : tokens conservés, session gardée, l'appelant reçoit l'`ApiError` du refresh, `retryable`.
- Limite connue : si le serveur fait tourner le token mais que sa réponse se perd, le client garde l'ancien refresh token, qui révoquera toutes les sessions au prochain refresh. Seul le backend peut corriger cela (délai de grâce).

## Services et mode mock

Chaque service a une interface, une implémentation HTTP et un mock, choisis par `EXPO_PUBLIC_API_MOCK=true` (`API_MOCK` de `constants/config.ts`) :

| Service | Interface                              | HTTP                                   | Mock                                       | Instance                                                   |
| ------- | -------------------------------------- | -------------------------------------- | ------------------------------------------ | ---------------------------------------------------------- |
| Auth    | `AuthApi` (`features/auth/types.ts`)   | `createAuthApi` (`api.ts`)             | `createMockAuthApi` (`mock.ts`)            | `features/auth/instance.ts`                                |
| Photos  | `PhotoApi` (`services/photo-api.ts`)   | `createPhotoApi` (`photo-api-http.ts`) | `createMockPhotoApi` (`photo-api-mock.ts`) | `sendPhoto` (`photo-api.ts`)                               |
| Traces  | `TrailsApi` (`features/trails/api.ts`) | `createTrailsApi`                      | `createMockTrailsApi` (`mock.ts`)          | `trailsApi` (`instance.ts`, pas encore branché aux écrans) |

Un nouveau service suit le même modèle. Les tests utilisent `createXApi(fauxClient)` ou le mock, jamais l'instance (qui charge `expo-secure-store`).

## Types de l'OpenAPI

- `schema.gen.ts` est généré depuis l'OpenAPI du backend (`internal/adapters/http/openapi.yaml` du repo `backend`, ou `GET /api/v1/openapi.yaml` d'un backend lancé) : `pnpm api:types <chemin-ou-url>`. Ne pas le modifier à la main ; il est exclu de Prettier et d'ESLint.
- Les DTO restent écrits à la main. `contract.ts` et les fichiers `*.contract.ts` des features vérifient au typecheck que chaque schéma de l'API reste compatible avec son DTO. Après une régénération, `pnpm typecheck` signale toute dérive : corriger le DTO et son mapper, jamais le fichier généré.
