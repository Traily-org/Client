# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

> Guide de contexte du repo `Client` de Traily, pour les agents IA et les développeurs de l'équipe.
> État vérifié le **23/10/2026** sur `feat/map` (carte MapTiler et development build, `develop` intégré).
> Installation, lancement et commandes : [README.md](README.md). Branches, commits, PR et Definition of Done : [CONTRIBUTING.md](CONTRIBUTING.md). Ce fichier ne les répète pas : il ajoute le contexte utile pour coder.
> **Mettre à jour « État actuel » et « Branches » après chaque merge dans `develop`.** Pour les autres repos, ne décrire que leur rôle et leur fonctionnement : leur état d'avancement se consulte directement dans ces repos.

## Traily en bref

Application mobile (iOS/Android) de randonnée gamifiée centrée sur la découverte naturaliste. L'utilisateur suit sa trace GPS et photographie les espèces rencontrées, que l'IA identifie. Ses photos alimentent ses collections façon « Pokédex » (herbier, bestiaire) et lui rapportent points et badges, avec des classements par trace, région et équipe. S'y ajoutent équipes/clans, modération communautaire et un cadre éthique (zones protégées, alertes). Projet Epitech MSc2, organisation GitHub `Traily-org`, multi-repo :

| Repo                              | Rôle                                                                                                                                       |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `Client` (ici)                    | app mobile Expo / React Native, client des randonneurs                                                                                     |
| `Web-app`                         | interface web des modérateurs : connexion modérateur, dashboard (6.1) et historique (6.3). Le signalement (6.2) reste dans le mobile       |
| `backend` (anciennement `Server`) | API REST Go (Gin, architecture hexagonale) sur PostgreSQL + PostGIS : auth, données, logique métier. Seul point d'entrée du mobile         |
| `IA`                              | micro-services IA (Go et Python/FastAPI) : identification d'espèces, analyse de traces, recommandations. Appelés uniquement par le backend |
| `Docs`                            | documents de cadrage : produit, architecture, organisation, process, qualité. Ils font foi en cas de divergence                            |

Contexte métier, architecture et organisation : [doc/project-overview.md](doc/project-overview.md).

## Rôle de ce repo

Unique client de la plateforme : UI, fonctions natives (GPS foreground/background, caméra, stockage local), mode hors connexion et consommation de l'API Go. Règles d'architecture (ARCHITECTURE.md) :

- le mobile ne parle **qu'à l'API Go** (`/api/v1/...`, `Authorization: Bearer <jwt>`), jamais directement aux services IA ;
- réponses API : `{ "data": ... }` ou `{ "error": { "code", "message" } }`, dates ISO 8601 UTC, IDs UUID v4 ;
- access token (15 min) + refresh token (30 j) stockés **uniquement** dans `expo-secure-store` ;
- photos envoyées directement vers S3/MinIO via une URL présignée fournie par l'API (le backend ne sert pas de proxy) ;
- offline critique (zones sans réseau) : cache SQLite + file d'actions rejouée à la reconnexion.

## Où se trouve le code

- Racine git = ce dossier. **L'app Expo est dans `traily-client/` : toutes les commandes pnpm/expo se lancent depuis ce sous-dossier.**
- Branche de travail : **`develop`**.
- `traily-client/CLAUDE.md` importe `AGENTS.md` : Expo SDK 57 a changé, lire https://docs.expo.dev/versions/v57.0.0/ avant d'écrire du code Expo. Ne pas se fier à la mémoire pour les API Expo / Expo Router. Exemple : `Tabs` importé depuis `expo-router` est déprécié en v57 (→ `expo-router/js-tabs`, `expo-router/tabs` ou `expo-router/unstable-native-tabs`), alors que `Stack.Protected` et l'export `ErrorBoundary` des routes existent.
- `traily-client/.claude/settings.json` active le plugin Claude Code `expo` : lancer Claude Code depuis `traily-client/` pour en bénéficier.

## Stack

| Domaine                            | Choix (versions de `package.json`)                                                                                                                                                                                |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework                          | Expo SDK 57 (`expo ~57.0.31`), React Native 0.86.3, React 19.2.3                                                                                                                                                  |
| Navigation                         | Expo Router 57 (routage par fichiers) ; `typedRoutes` et `reactCompiler` activés dans `app.json`                                                                                                                  |
| Langage                            | TypeScript ~6.0.3, `strict: true`, alias `@/*` → `src/*`                                                                                                                                                          |
| Styles                             | NativeWind 4.2.6 + Tailwind 3.4 (`className`) ; couleurs par rôles (`bg-surface`, `text-foreground-muted`…), clair/sombre, définies dans `src/constants/theme-colors.ts`                                          |
| Carte                              | `@maplibre/maplibre-react-native` 11 (natif), `maplibre-gl` 6 (web) ; fonds MapTiler (`outdoor-v2`, `hybrid`, `topo-v2`, ombrage du relief par `terrain-rgb-v2` et courbes de niveau `contours-v2`), plan gratuit |
| Build natif                        | development build EAS (`expo-dev-client`, `eas.json`), tâches `task build:*` qui ne reconstruisent qu'à changement d'empreinte native (`@expo/fingerprint`)                                                       |
| Qualité                            | ESLint 9 (flat config `eslint-config-expo`), Prettier 3 + `prettier-plugin-tailwindcss`, Jest + jest-expo et React Native Testing Library, CI GitHub Actions (`.github/workflows/ci.yml`)                         |
| Paquets                            | pnpm uniquement (`packageManager: pnpm@10.13.1`) ; overrides et règles de build dans `pnpm-workspace.yaml`                                                                                                        |
| Dev local                          | Docker (`node:22-alpine`, Metro sur le port 8081) + Taskfile (go-task)                                                                                                                                            |
| Prévus (ADR), pas encore installés | Zustand, expo-location + expo-task-manager, expo-camera, expo-image-picker, expo-sqlite, expo-secure-store, expo-network                                                                                          |

## Commandes

Liste complète (local et Docker) : [README.md](README.md#lancer-lapplication). À retenir pour coder, depuis `traily-client/` :

```bash
pnpm typecheck && pnpm lint && pnpm format:check && pnpm test:coverage   # les 4 checks de la CI (couverture avec seuil)
pnpm test                                                                # tests seuls, sans couverture
pnpm exec jest src/chemin/fichier.test.ts                                # un seul fichier de test
pnpm exec jest -t "nom du test"                                          # un seul test
pnpm expo install <paquet>                                               # ajouter un module Expo (version alignée sur le SDK)
pnpm expo install --check                                                # versions alignées sur le SDK 57 (--fix pour corriger)
```

Dans le conteneur Docker, préfixer par `docker exec traily_client_dev`.

La carte native exige un **development build** (module natif MapLibre, incompatible avec Expo Go) : `task eas:init` une fois, puis `task build:android` (build cloud EAS, sans Android Studio) et `task start` au quotidien. Détail dans le [README](README.md#development-build). `app.json` fixe `com.traily.app` comme `ios.bundleIdentifier` et `android.package` : modifiable tant que l'app n'est pas publiée sur les stores. Le conteneur Docker peut toujours servir Metro au development build. Variable requise dans `traily-client/.env` : `EXPO_PUBLIC_MAPTILER_KEY`.

## Architecture du code

```
traily-client/
  app/                         # routes Expo Router
    _layout.tsx                # layout racine : importe global.css, ThemeRoot (thème clair/sombre) + <Stack /> sans header
    (app)/                     # groupe hors URL de l'app connectée : _layout (Stack avec header, sauf carte et capture ; déclare modals et panneau)
      index.tsx                # écran d'accueil = la carte (/) avec les sentiers à proximité (TRA-137 : tracés et départs ; toucher ou appui long → cadrage, focus et aperçu TrailPreview au-dessus des boutons d'angle, qui ouvre la fiche ; zoom sur un seul sentier → focus et aperçu sans bouger la carte ; le sentier en focus montre ses points d'intérêt en vignettes photo et sa croix d'arrivée, comme sur la fiche, photo en grand au toucher) + MapControls (recherche, paramètres, équipe, profil) + rando en cours (HikeStatusCard sous la recherche, HikeActionBar en bas, HikeRecenterButton au-dessus du coin droit ; vue rando TRA-140 : useHikeMap passe `hike` à TrailyMap)
      settings/                # index (/settings : rend SettingsScreen), personal-info (modale, vide : 3.4), credits (modale : attributions de la carte), onboarding (page, vide : 7.3)
      trail/[trailId]          # fiche rando (TRA-81) en formSheet, pour les liens hors recherche (carte d'accueil, historique, liens profonds), avec le bouton Choisir branché sur la rando ; la recherche ouvre TrailSheetPanel à la place
      user/[userId]            # profil public du créateur d'un sentier, en modale (vide : 3.4)
      search, capture/, hike-summary, species/[speciesId], profile/, leaderboard, team/
                               # écrans vides (PlaceholderScreen) : un commentaire donne la story et la feature cible
    onboarding.tsx             # écran vide (7.3)
    (public)/                  # groupe hors URL : _layout (Stack sans header), login, register (/login, /register) : placeholders
  src/
    components/                # UI partagée sans métier : glass-surface, glass-button (verre Liquid Glass sur iOS 26+, givré ailleurs, teinte optionnelle), icon (SF Symbols / Material Symbols), theme-root (applique le thème à toute l'app), list-section + list-row / list-switch-row / list-choice-row (lignes de réglages génériques, accessibles par défaut : rôle, libellé, zone tactile de 44 px ; grisées tant qu'aucune action n'est branchée), header-close-button (« Fermer » des modales, indispensable sur web), photo-viewer (aperçu plein écran d'une photo avec légende et crédit) ; placeholder-screen.tsx (écran vide + boutons de parcours) : temporaire, marqué TODO(design)
    features/<feature>/        # code par fonctionnalité ; map/ implémenté (components/ dont map-controls, search-panel et trail-route-map, hooks/use-map-mode (fond de carte choisi et `MAP_MODE_OPTIONS`), services/trails-geojson (sentiers de la carte d'accueil en GeoJSON), style/, assets/) ; trails/ : résultats de recherche (cartes de sentier) et fiche rando (photo de couverture, détails, créateur, points d'intérêt, carte du tracé, favori en mémoire, bouton « Choisir cette randonnée ») ; corps commun (TrailSheetContent, fond `surface`) qui défile sous l'étoile, la croix et le bouton Choisir flottants ; dans la recherche, la fiche monte en panneau par-dessus les résultats (TrailSheetPanel, fermé par la croix, en tirant la barre du haut ou en touchant le champ de recherche ; la barre utilise le PanResponder de React Native, pas react-native-gesture-handler qui, sur web, avalait le clic suivant) ; photos agrandies au toucher (PhotoViewer), sentiers de la carte d'accueil (useHomeMapTrails : zone visible + marge, rechargée seulement quand l'écran en sort ; getTrailsInArea simule la recherche par bbox de TRA-82 ; focus dans services/trail-focus : par toucher ou appui long, la carte cadre le sentier ; par zoom, seulement à partir du zoom 13,5 et si un seul sentier traverse le centre de l'écran, gardé jusqu'au zoom 12,5, sans bouger la caméra, et un aperçu fermé ne revient qu'après avoir dézoomé ou quitté le sentier ; tracé coloré selon la difficulté, rôles `difficulty-*-route` lus via `mapOverlayColors` ; un sentier choisi pour la rando, depuis la recherche ou la fiche, est cadré et reste seul sur la carte, en focus, sans aperçu, jusqu'à ce qu'on le retire ou qu'on termine la rando), données fictives dans services/ en attendant l'API (photos Wikimedia Commons créditées, tracés dérivés des croquis par route-geometry) ; hike-session/ : rando en cours (sentier choisi, chrono, pause, état en mémoire). Positions GPS simulées en attendant TRA-76 (services/location-simulator, une par seconde à 4 km/h, bruit qui dérive lentement ; scénarios tracé suivi, détour, chemin bloqué, GPS aberrant, au choix dans Paramètres > Développement, `__DEV__` seulement), passées à `recordFix`, que le service GPS appellera à la place. services/hike-tracking (`addFix`, pur, testé) : rejette les positions imprécises (> 30 m) ou trop loin pour avoir été marchées (> 15 km/h) ; enregistre la trace réelle (un point tous les 5 m, pour ne pas compter le bruit comme distance : c'est la distance affichée) ; avance la progression sur le tracé prévu sans jamais reculer (un demi-tour ne la défait pas, rejoindre plus loin saute la portion évitée), en ne cherchant que de 50 m derrière à 300 m devant tant qu'on est sur le tracé (pour qu'une boucle ne saute pas à sa fin) ; hors tracé au-delà de 20 m pendant 3 positions, de retour sous 12 m pendant 2 ; cap du tracé dessus (retourné si on le marche à l'envers), sens de la marche en dehors. services/polyline : géométrie en mètres (projection, découpe, décalage). useHikeMap : `hike` pour la carte, suivi coupé par un geste et repris par Recentrer ou à chaque démarrage et reprise, vibrations à la sortie et au retour sur le tracé (useOffTrailFeedback) ; HikeStatusCard : bandeau « Hors tracé · 35 m », Restant et barre selon la progression sur le tracé ; settings/ : écran Paramètres (TRA-127), réglages pas encore branchés affichés grisés
    constants/theme.ts         # Fonts, Spacing
    constants/theme-colors.ts  # rôles de couleur clairs/sombres, source unique du thème, palettes fixes mapOverlayColors / photoViewerColors, withAlpha ; aucun import (lu aussi par tailwind.config.js)
    constants/accessibility.ts # zone tactile minimale (44 px)
    constants/config.ts        # réglages de l'app (MAP_MIN_ZOOM) ; prévu : URLs, timeouts
    constants/motion.ts        # durées et courbes d'animation partagées
    hooks/                     # use-theme-preference (choix Système / Clair / Sombre, en mémoire), use-theme-colors (couleurs du mode actuel, pour les icônes et les `StyleSheet`)
    utils/bounds.ts            # boîtes [ouest, sud, est, nord] : englobante, marge, inclusion, intersection, ligne qui traverse une boîte ; type Viewport (zone + zoom)
    global.css                 # directives Tailwind + variables de polices web
  scripts/dev-build.mjs        # suivi par empreinte native des development builds (appelé par Taskfile)
  eas.json                     # profil EAS `development`
  Dockerfile, docker-compose.yml, Taskfile.yml, .env.example   # environnement de dev
```

Ce qui demande de lire plusieurs fichiers :

- **Découpage par feature** (décidé, TRA-120) : `src/features/<feature>/` regroupe tout le code d'une zone du schéma de navigation, avec des sous-dossiers `components/`, `hooks/`, `services/` créés à la demande. Chaque feature expose son API via `index.ts` (`@/features/map` → `TrailyMap`, `getMapStyle`, `getAllAttributions`, type `MapMode`). Les routes `app/` restent fines et assemblent les features. Les règles d'import sont dans [CONTRIBUTING.md](CONTRIBUTING.md#architecture) ; ESLint (`eslint.config.js`) bloque l'import d'un fichier interne d'une feature, une feature importée par le partagé et les cycles. Le Quality Plan décrit encore une structure par couches : alignement en cours (TRA-121).
- **Variantes de plateforme** : Metro charge `X.web.tsx` sur web et `X.tsx` sur natif. `TrailyMap` et `TrailRouteMap` (aperçu d'un tracé avec vignettes photo : zoom avant et déplacement, jamais plus large que le cadrage initial) utilisent MapLibre Native d'un côté et `maplibre-gl` dans une `div` de l'autre. Les deux fichiers doivent exporter la même API ; `MapLegalNotices`, `useMapMode` (fond de carte choisi dans les paramètres) et les marqueurs (`PhotoPinMarker`, rendus sur web dans les éléments `maplibre-gl` par `createPortal`) sont communs aux deux.
- **Carte** : `getMapStyle(mode, route?)` (`src/features/map/style/map-styles.ts`) télécharge le style MapTiler du mode (`trail` → `outdoor-v2`, `satellite` → `hybrid`, `satellite-relief` (« Satellite 3D ») → `hybrid` avec, entre l'image et les routes, un ombrage du relief tiré des tuiles d'altitude `terrain-rgb-v2` (estompé au-delà du zoom 14, où ces tuiles s'arrêtent et l'ombrage devient flou) et les courbes de niveau `contours-v2` en blanc discret, qui prennent le relais de près, `topo` → `topo-v2`, mis en cache par mode ; MapLibre Native n'a pas de terrain 3D, d'où un ombrage et non un relief en volume) et, si on lui passe `route`, y ajoute ce tracé (source GeoJSON `route`, utilisé par `TrailRouteMap`). La carte d'accueil dessine ses sentiers dans une source GeoJSON `trails` (couches de `getTrailLayers` : point de départ en dessous du zoom 10, tracé complet au-delà, chaque sentier dans la couleur de son niveau (`routeColor` de `DIFFICULTY` : vert, orange, rouge), reprise par la carte de la fiche ; sentier choisi ou en focus plus épais, les autres estompés pendant un focus ; vignettes masquées sous le zoom 11) : composants `GeoJSONSource` + `Layer` sur natif, source ajoutée au style et `setData` sur web. `onViewportChange` remonte la zone visible et le zoom au chargement puis à chaque arrêt de la carte. Le toucher utilise la zone tactile de 44 px de la source ; l'appui long cherche un sentier dans un carré de 44 px autour du doigt (`queryRenderedFeatures`). Sur web : clic (10 px autour du trait) ou clic droit (`contextmenu`). Vue rando (TRA-140, prop `hike` de `TrailyMap`, caméra pilotée par `useHikeCamera`, commun aux deux plateformes, réglages dans `components/hike-camera.ts`) : en marche, la caméra suit le marcheur, carte tournée dans le sens de marche, inclinée à 60° (maximum de MapLibre), marcheur à 70 % de la hauteur, zoom au maximum (18) au départ, limité entre 14 et 18 (limites posées une fois la caméra arrivée, sinon le zoom saute) ; un geste à la main (`userInteraction` sur natif, `originalEvent` sur web) coupe le suivi (`onStopFollowing`) et le recentrage garde le zoom choisi ; en pause, tout le sentier cadré, nord en haut et à plat ; à la fin, le sentier fait cadré de même, puis retour à l'exploration. La source GeoJSON `hike` (`getHikeLayers`) grise la partie faite du tracé prévu et dessine par-dessus la trace réelle, toujours visible (ligne bleue fine, détours compris) ; le marcheur est un marqueur (`HikePositionMarker`) dont la flèche est tournée par le cap moins l'orientation de la carte sur natif, et par `maplibre-gl` (`rotationAlignment: "map"`) sur web. Sur web, `fitBounds` passe `absolutePadding` pour remplacer le padding laissé par le suivi. Il lève une erreur si `EXPO_PUBLIC_MAPTILER_KEY` manque ; `TrailyMap` la remonte à l'error boundary tant qu'aucun style n'est chargé. Le zoom arrière minimal est `MAP_MIN_ZOOM` (`src/constants/config.ts`, 0 = aucune limite). Sur web, le worker `maplibre-gl` est chargé depuis jsDelivr (Metro ne gère pas `import.meta.url`) : le web ne sert qu'au développement.
- **Obligations légales MapTiler** (plan gratuit) : logo MapTiler cliquable + attribution « © MapTiler © OpenStreetMap contributors » **toujours visible** (CGU §6.1 et §6.7), rendus par `MapLegalNotices` à la place de l'attribution repliable de MapLibre. Interrupteur `EXPO_PUBLIC_MAPTILER_LEGAL_NOTICES` (activé sauf `false`) : ne le désactiver qu'avec un plan payant, et même alors seul le logo peut disparaître, pas la mention texte. À `false`, le natif garde le bouton « i » repliable de MapLibre (au-dessus des boutons de coin) et le web, réservé au dev, n'affiche aucune attribution. Le plan gratuit est limité à un usage non commercial (CGU Cloud §1.2). L'écran `/settings/credits` lit les mêmes attributions (`MAP_ATTRIBUTIONS`) : toute nouvelle source de carte s'y ajoute.
- **Styles** : NativeWind n'injecte les classes que si un module de l'app importe `src/global.css` (fichier `input` de `metro.config.js`). C'est fait dans `app/_layout.tsx` : ne pas déplacer cet import. Le runtime JSX de NativeWind (`jsxImportSource: "nativewind"` dans `babel.config.js`) exige `react-native-css-interop` en dépendance directe : pnpm ne le hisse pas depuis `nativewind`.
- **Thème** (TRA-126, TRA-136) : les composants utilisent des **rôles** de couleur (`bg-surface`, `text-foreground-muted`, `bg-chip-selected`…), jamais `gray-*` ni hexadécimal. Les rôles et leurs valeurs claire et sombre sont dans `src/constants/theme-colors.ts`, que `tailwind.config.js` lit pour déclarer les classes (`rgb(var(--color-<role>))`) : ce fichier ne doit rien importer, sinon Metro, Prettier et la CI ne le chargent plus. `ThemeRoot` (`app/_layout.tsx`) pose les variables du mode actuel, applique le choix de l'utilisateur (`useThemePreference`, « Système » par défaut, en mémoire seulement) et le thème de navigation (headers). `darkMode: "class"` est obligatoire : avec `media`, NativeWind refuse la bascule manuelle sur web, et l'app démarre en clair sur web jusqu'à ce que `ThemeRoot` applique « Système ». Après l'ajout d'un rôle, relancer Metro avec `--clear`. Les valeurs claires reprennent la palette de l'accueil (style de Lucas : texte `#1e1e2f`, fond lavande, accent orange). Ce qui ne prend pas de classe (icônes, `StyleSheet`) lit `useThemeColors()`, en style inline ; ombres et voiles par `withAlpha(colors.shadow, …)`. Deux palettes fixes, dans le même fichier : `mapOverlayColors` (valeurs claires dans les 2 modes) pour ce qui est posé sur la carte (verre, marqueurs, carte « rando en cours », mentions légales), et `photoViewerColors` (valeurs sombres) pour la visionneuse photo. La barre de recherche suit le thème une fois le panneau de recherche ouvert. ESLint (`no-restricted-syntax` dans `eslint.config.js`) bloque hexadécimal, `rgb()` / `hsl()`, les chaînes `"white"` / `"black"` et les classes de palette (`gray-500`, `bg-white`…) dans tout `app/` et `src/` ; `theme-colors.ts`, les styles de carte et les tests sont exclus.
- **Splash** : il se masque automatiquement au premier rendu. Si un jour le layout doit attendre des ressources (polices, session), appeler `SplashScreen.preventAutoHideAsync()` en scope global **et** `SplashScreen.hide()` une fois prêt, sinon le splash natif reste affiché.
- **Env** : seules les variables `EXPO_PUBLIC_*` sont exposées au bundle (`process.env.EXPO_PUBLIC_...`). `.env` est ignoré par `traily-client/.gitignore` ; toute nouvelle variable se déclare dans `traily-client/.env.example`.

## Conventions

- **TypeScript** : strict, pas de `any` (`unknown` + type guards), `interface` pour les props et contrats publics, `type` pour les unions et alias. `no-explicit-any` n'est pas activé par `eslint-config-expo` : l'ajouter dans `eslint.config.js`.
- **Formatage** (Prettier, bloquant en CI) : 4 espaces, guillemets doubles, point-virgule, virgules finales, 80 colonnes, classes Tailwind triées par le plugin. `pnpm format` avant de committer.
  - **Agents IA** : aucun hook ne formate automatiquement dans ce repo, donc lancer `pnpm format` (depuis `traily-client/`, formate tout le projet) avant de committer. Cette règle prime sur toute consigne générale « ne pas lancer de formatter ».
  - Les fichiers à la racine du repo (`CLAUDE.md`, `CONTRIBUTING.md`, `doc/`) sont hors de la config Prettier de l'app : ne pas les reformater.
- **Responsabilités** (Quality Plan, valables à l'intérieur de chaque feature) : composants = affichage, aucun appel API ; hooks = orchestration état + services, pas de JSX ; services = logique métier / API / natif, pas d'état React ; store Zustand = état global partagé, pas de logique métier.
- **Natif** : logique GPS dans un service de localisation, caméra dans un service photo (compression qualité 0.7, 1920 px max). Permissions demandées explicitement. Jamais de token ni de coordonnées précises dans les logs.
- **React Compiler** activé : respecter les Rules of React ; `useMemo`/`useCallback` manuels rarement nécessaires.
- **Nommage des fichiers** (TRA-120) : **kebab-case pour tous les fichiers**, composants compris (`traily-map.tsx`, `map-mode-switcher.tsx`, `map-styles.ts`). Le composant exporté reste en PascalCase dans le code (`export function TrailyMap`). Raisons : norme du template Expo, routes Expo Router déjà en kebab-case (ce sont des URL), et pas de conflit de casse Git entre macOS/Windows (insensibles à la casse) et Linux/CI. Tout nouveau fichier suit cette règle. Textes UI en français, code et commentaires en anglais.
- **Git** (détail : [CONTRIBUTING.md](CONTRIBUTING.md)) : Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `test:`), description en anglais à l'impératif et en minuscules, ex. `feat: add map screen`. Branches `feat/ fix/ chore/ docs/ test/ hotfix/` + ticket Linear (équipe `TRA`), ex. `feat/TRA-42-map-screen`. 1 ticket = 1 branche = 1 PR. **Brancher depuis `develop` et ouvrir la PR vers `develop`** (1 approbation, squash uniquement : le titre de la PR devient le message du commit, il suit donc la même convention). `main` n'accepte que des PR depuis `develop`. Capture ou vidéo dans les PR UI.
- **Tests** (TRA-131) : Jest + `jest-expo` et React Native Testing Library, fichier `*.test.ts(x)` à côté du code testé. `jest.setup.ts` mocke pour tous les tests safe-area, worklets et Reanimated ; les modules natifs hors Expo ont un mock partagé dans `__mocks__/<paquet>` (ex. `@maplibre/maplibre-react-native`) ; `expo-router` (`useRouter`, `Link`) et les services réseau se mockent dans chaque fichier de test. Pas de snapshots, et pas d'exclusion de couverture pour atteindre le seuil (60 % lignes, instructions et fonctions, 50 % branches, bloquant en CI).
- **Definition of Done** : exigences du ticket couvertes, CI verte, tests si nécessaire, revue par un membre, doc à jour, testé en environnement de dev.

## État actuel (23/10/2026)

- **Sur `develop` après le merge de TRA-109** : squelette Expo Router qui rend bien ses routes (accueil, `auth/login`, `auth/register` en placeholder), NativeWind chargé, thème light/dark défini (non exposé à Tailwind), CI GitHub Actions, environnement Docker de dev, documentation.
- **Apporté par `feat/map`** : carte MapLibre sur fonds MapTiler à trois modes (sentier, satellite, relief) avec un tracé et un marqueur de démo, obligations légales MapTiler, écran crédits, development build EAS automatisé par le Taskfile.
- **Absent** : navigation (onglets, garde d'auth), client API, état global, auth, GPS, caméra, offline. Pas d'icônes ni de splash propres à l'app : Expo affiche son icône par défaut, et le splash est un fond bleu uni (`assets/images/splash-icon.png` est une image transparente, à remplacer par le logo).
- **Vérifications** (`feat/map` après le merge de `develop`) :

| Check                    | Résultat                                                                |
| ------------------------ | ----------------------------------------------------------------------- |
| `pnpm typecheck`         | OK                                                                      |
| `pnpm lint`              | OK                                                                      |
| `pnpm format:check`      | OK (fins de ligne LF, imposées par `.gitattributes`)                    |
| `pnpm test`              | OK (0 test)                                                             |
| `npx expo-doctor@latest` | OK, 21/21                                                               |
| `expo prebuild` Android  | OK (`com.traily.app`) ; build EAS pas encore lancé (compte Expo requis) |

L'analyse détaillée du 09/10 ([doc/client-analysis.md](doc/client-analysis.md)) décrit l'état d'avant TRA-109 : la plupart de ses constats sont résolus.

## Branches

| Branche                                         | Rôle                                    | État                                                                                                                                                                     | À faire                                                                                                     |
| ----------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `main`                                          | releases (branche par défaut)           | en retard sur `develop` ; ne compile pas                                                                                                                                 | ne pas en partir ; resynchroniser par PR `develop` → `main` une fois `develop` stable                       |
| `develop`                                       | intégration, base de travail            | reçoit TRA-109                                                                                                                                                           | brancher ici                                                                                                |
| `feat/map` (Lucas)                              | carte MapTiler, development build EAS   | `develop` mergé dedans ; pas de ticket Linear                                                                                                                            | ouvrir la PR vers `develop`                                                                                 |
| `chore/frontend-ci`, `chore/frontend-docker`    | CI, Docker                              | intégrées par TRA-109                                                                                                                                                    | supprimables                                                                                                |
| `feat/init-project`                             | source de la PR #1                      | contenu identique à `develop`                                                                                                                                            | obsolète, supprimable après accord de l'équipe                                                              |

Simuler une fusion sans toucher au working tree : `git merge-tree --write-tree --name-only origin/<a> origin/<b>`.

## Recommandations (ordre conseillé)

1. **Rendre la CI obligatoire** : ajouter les jobs `Typage (tsc)`, `Lint (ESLint)`, `Formatage (Prettier)` et `Tests (Jest)` comme status checks requis dans le ruleset GitHub « Protect main/develop », plus `Protection main (PR uniquement depuis develop)`. Les checks n'apparaissent dans la liste qu'après une première exécution de la CI.
2. **Carte (suite de `feat/map`)** : restreindre la clé MapTiler à l'app dans le tableau de bord (aucune restriction aujourd'hui), passer à un plan MapTiler payant avant tout usage commercial, lancer et tester le premier development build sur téléphone.
3. **Identité de l'app** : icônes, splash et favicon dans `assets/` (puis les référencer dans `app.json`), nom « Traily ». `ios.bundleIdentifier` et `android.package` valent `com.traily.app` : à confirmer avant la première publication sur les stores.
4. **Fondations** : navigation (onglets + `Stack.Protected` pour l'auth), tokens de thème dans Tailwind (couleurs faites, TRA-126 ; restent espacements, rayons, typographie), client API typé avec mocks (en attendant les endpoints nécessaires côté backend), Zustand + `expo-secure-store`, règle ESLint `@typescript-eslint/no-explicit-any`.
5. **Features MVP** (backlog `Must`) : GPS et traces, photo géolocalisée, collections, profil. Voir [doc/frontend-roadmap.md](doc/frontend-roadmap.md).

## Pièges connus

- Conflit sur `pnpm-lock.yaml` : garder une version puis relancer `pnpm install`. Le lockfile est exclu de Prettier (`.prettierignore`) : ne jamais le formater.
- ESLint doit rester en v9 tant que `eslint-plugin-react` (tiré par `eslint-config-expo` 57) ne supporte pas la v10 (erreur `contextOrFilename.getFilename is not a function`).
- pnpm est fixé en 10.13.1 : les réglages vont dans `pnpm-workspace.yaml` avec les clés de pnpm 10 (`overrides`, `ignoredBuiltDependencies`). `allowBuilds` est une clé de pnpm 11, ignorée ici. Le champ `pnpm` de `package.json` n'est plus lu par pnpm 11 : ne pas l'utiliser.
- `tsconfig.json` doit garder `nativewind-env.d.ts` dans `include` : sinon `expo start` réécrit le fichier (indenté à 2 espaces) et `format:check` échoue.
- `expo-types.d.ts` fournit les types ambiants d'Expo (dont les imports `*.css`) sur un checkout propre. Sans lui, `tsc` échoue en TS2882 tant qu'`expo-env.d.ts` (généré par `expo start`, ignoré par git) n'existe pas.
- Docker : le conteneur tourne en root, donc `.expo/` et `expo-env.d.ts` sont créés en root dans le checkout (ignorés par git ; `sudo` pour les supprimer). Ajouter une dépendance avec `docker exec traily_client_dev pnpm expo install <paquet>` : le store pnpm est fixé dans le `Dockerfile` (`npm_config_store_dir`). `node_modules` vit dans un volume nommé que `docker compose up --build` ne met pas à jour : après un pull qui touche `package.json` ou le lockfile, lancer `docker exec traily_client_dev pnpm install` (sinon erreurs « Unable to resolve »).
- Les fichiers Markdown à la racine (`README.md`, `CONTRIBUTING.md`, `CLAUDE.md`, `doc/`) sont hors de la config Prettier de l'app : un formatage à l'enregistrement dans l'éditeur applique les réglages perso (ex. `prettier.proseWrap`) et produit un diff inutile.
- Sous Windows, cloner le repo dans un chemin court : au-delà de 260 caractères, la résolution ESM de Node échoue dans `node_modules/.pnpm` (constaté : Vitest `ERR_PACKAGE_IMPORT_NOT_DEFINED`). Les fins de ligne sont forcées en LF par `.gitattributes`.
- Port 8081 : Metro l'utilise, et le conteneur Docker du client le publie. Si une autre stack locale (backend compris) occupe déjà ce port, changer le port publié d'un côté.
- Les règles GitHub imposent le squash merge : après une release `develop` → `main`, resynchroniser `main` dans `develop` pour éviter des conflits à la release suivante.
- Splash Android : le plugin `expo-splash-screen` référence toujours `@drawable/splashscreen_logo` ; sans `image` dans sa config, le build Gradle échoue (`resource drawable/splashscreen_logo not found`, à l'étape `processDebugResources`). Garder une image, même transparente.
- EAS : le projet est `traily` de l'organisation Expo `traily-epitech` (`extra.eas.projectId` et `owner` dans `app.json`). Les logs de build téléchargés par leur URL signée sont compressés en brotli (`curl --compressed`).
- Coordonnées : MapLibre et GeoJSON utilisent `[lng, lat]`, alors que l'API prévue prend `near=<lat,lng>`. Centraliser la conversion.
