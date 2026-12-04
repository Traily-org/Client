# Tests E2E mobiles

> Ticket [TRA-132](https://linear.app/traily/issue/TRA-132), 03/12/2026.

Un parcours lance l'app Android, se connecte et attend que la carte soit chargée : [`traily-client/e2e/flows/launch-login-map.yaml`](../traily-client/e2e/flows/launch-login-map.yaml). L'API est simulée, la carte vient vraiment de Mapbox.

## Choix

- **Maestro** pilote l'app. Expo le documente pour ses tests E2E, et il fonctionne avec le development build sans modifier le projet natif. Écarté : Detox, qui demande une configuration native et dont Expo a archivé le guide.
- **Microcks** simule l'API à partir du contrat OpenAPI du backend (`internal/adapters/http/openapi.yaml`), importé tel quel. Ses exemples nommés sont les seules réponses simulées : le Client ne contient ni exemple, ni copie du contrat. Leur conformité au contrat et à la vraie API est vérifiée côté backend ([TRA-164](https://linear.app/traily/issue/TRA-164), [TRA-165](https://linear.app/traily/issue/TRA-165)).

## Prérequis

- Docker, Node 22, [go-task](https://taskfile.dev) et Java 17 ou plus
- [Maestro](https://docs.maestro.dev) 2.13.0
- un émulateur Android démarré, avec le [development build](../README.md#development-build) installé
- `EXPO_PUBLIC_MAPBOX_TOKEN` dans `traily-client/.env`
- le repo [`backend`](https://github.com/Traily-org/backend) cloné à côté de celui-ci, sur `develop` et à jour (`git pull`) : les réponses simulées sont celles de ce clone

Le development build doit contenir les modules natifs du code testé. Sinon l'app affiche « Cannot find native module » et le parcours échoue avant l'écran de connexion : refaire un build.

Expo refuse de démarrer si `.env` contient `REACT_NATIVE_PACKAGER_HOSTNAME`, même vide : supprimer la ligne, ou la déplacer dans `.env.local`.

## Lancer

Depuis `traily-client/` :

```bash
task e2e:mocks    # sert l'API simulée sur le port 8585
task e2e:start    # Metro, branché sur l'API simulée ; à laisser tourner
```

Dans un second terminal :

```bash
task e2e:run      # lance les parcours
task e2e:mocks:stop
```

Si le backend est cloné ailleurs, indiquer le chemin du contrat, absolu ou relatif à `traily-client/` :

```bash
OPENAPI_SPEC=~/autre/dossier/internal/adapters/http/openapi.yaml task e2e:mocks
```

Les captures et les journaux de chaque essai sont dans `traily-client/.expo/e2e/`.

Sous WSL, avec un émulateur Windows, indiquer les outils à utiliser avant `task e2e:run` (chemins à adapter) :

```bash
export ADB=/mnt/c/Users/<utilisateur>/AppData/Local/Android/Sdk/platform-tools/adb.exe
export MAESTRO=$HOME/android-tools/maestro/maestro/bin/maestro
export JAVA_HOME=$HOME/android-tools/jdk
```

Essayé avec WSL en réseau `mirrored` (`networkingMode=mirrored` dans `.wslconfig`).

## Il manque une réponse

Microcks répond 400 quand aucun exemple du contrat ne correspond à la requête. Dans le parcours, la connexion échoue alors et « Rechercher » n'apparaît pas.

- **Exemple absent :** le demander côté backend (TRA-164), ne pas l'écrire dans le Client. Tant que TRA-164 n'est pas terminé, le contrat n'a pas d'exemple de connexion et le parcours ne peut pas réussir.
- **Compte ou identifiant différent :** les parcours utilisent ceux des exemples du contrat. Les lire dans `openapi.yaml`, ne pas en inventer.
- **Version de l'API changée :** l'URL simulée la contient. La modifier dans `e2e:start` (`Taskfile.yml`).

## Reprise en CI

La CI ne lance pas encore ces tests ; c'est prévu avec le pipeline mobile ([TRA-100](https://linear.app/traily/issue/TRA-100)).

- **L'API simulée** demande Docker, go-task, curl et un accès à quay.io. Récupérer `develop` du backend (checkout), donner le chemin de son `openapi.yaml` dans `OPENAPI_SPEC`, puis lancer `task e2e:mocks`.
- **Le parcours** (`task e2e:start`, puis `task e2e:run`) demande en plus Node et les dépendances du projet, Java, Maestro, un émulateur, l'APK du development build et le secret `EXPO_PUBLIC_MAPBOX_TOKEN`. L'affichage de la carte sur un émulateur sans carte graphique n'a pas été essayé. Mapbox facture au nombre d'utilisateurs actifs : chaque émulateur neuf peut compter pour un.
