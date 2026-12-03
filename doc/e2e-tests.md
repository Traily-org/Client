# Tests E2E mobiles

> Ticket [TRA-132](https://linear.app/traily/issue/TRA-132), 03/12/2026.

Un parcours lance l'app Android, se connecte et attend que la carte soit chargée : [`traily-client/e2e/flows/launch-login-map.yaml`](../traily-client/e2e/flows/launch-login-map.yaml). L'API est simulée, la carte vient vraiment de Mapbox.

## Choix

- **Maestro** pilote l'app. Expo le documente pour ses tests E2E, et il fonctionne avec le development build sans modifier le projet natif. Écarté : Detox, qui demande une configuration native et dont Expo a archivé le guide.
- **Microcks** simule l'API à partir du contrat OpenAPI du backend, téléchargé à chaque démarrage depuis sa branche `develop`. Le contrat n'a pas d'exemple de connexion réussie : nos réponses sont dans `traily-client/e2e/mocks/`, et Microcks les ajoute au contrat.

## Prérequis

- Docker, Node 22, [go-task](https://taskfile.dev) et Java 17 ou plus
- [Maestro](https://docs.maestro.dev) 2.13.0
- un émulateur Android démarré, avec le [development build](../README.md#development-build) installé
- `EXPO_PUBLIC_MAPBOX_TOKEN` dans `traily-client/.env`

Expo refuse de démarrer si `.env` contient `REACT_NATIVE_PACKAGER_HOSTNAME`, même vide : supprimer la ligne, ou la déplacer dans `.env.local`.

## Lancer

Depuis `traily-client/` :

```bash
task e2e:mocks    # vérifie les réponses simulées, puis les sert sur le port 8585
task e2e:start    # Metro, branché sur l'API simulée ; à laisser tourner
```

Dans un second terminal :

```bash
task e2e:run      # lance les parcours
task e2e:mocks:stop
```

Les captures et les journaux de chaque essai sont dans `traily-client/.expo/e2e/`.

Sous WSL, avec un émulateur Windows, indiquer les outils à utiliser avant `task e2e:run` (chemins à adapter) :

```bash
export ADB=/mnt/c/Users/<utilisateur>/AppData/Local/Android/Sdk/platform-tools/adb.exe
export MAESTRO=$HOME/android-tools/maestro/maestro/bin/maestro
export JAVA_HOME=$HOME/android-tools/jdk
```

Essayé avec WSL en réseau `mirrored` (`networkingMode=mirrored` dans `.wslconfig`).

## Quand les réponses simulées ne sont plus à jour

`task e2e:mocks` compare nos réponses au contrat du jour et refuse de démarrer si elles ne le respectent plus. `task e2e:contract` fait la même vérification seule, sans émulateur.

| Message | Cause |
| --- | --- |
| `absent du contrat` | la route a été supprimée ou renommée |
| `required property '…' not found` | la réponse a un nouveau champ obligatoire |
| `property '…' is not defined in the schema` | le champ a été retiré |
| `Expecting 200 but got 400` | la requête ne respecte plus le contrat, par exemple un nouveau champ obligatoire |
| `le contrat est « … », les exemples visent « … »` | le nom ou la version de l'API a changé |

Corriger `examples.yaml`, **puis vérifier le code de l'app qui utilise cette route** : il est probablement touché aussi. Si la version de l'API change, la modifier dans `examples.yaml`, `metadata.yaml` et l'URL de `e2e:start` (`Taskfile.yml`).

La vérification porte sur la forme des échanges, pas sur le comportement du backend.

## Simuler une nouvelle route

1. Ajouter la requête et la réponse dans `examples.yaml`, sous `"MÉTHODE /chemin"` comme dans le contrat.
2. S'il y a plusieurs réponses possibles, ajouter dans `metadata.yaml` la règle qui choisit l'exemple.
3. Lancer `task e2e:contract`.

Deux pièges : Microcks ne lit pas les ancres YAML (`&`, `*`), et il refuse les e-mails en `.test`.

`E2E_OPENAPI` remplace le contrat par une autre URL ou un fichier, par exemple celui d'une branche du backend :

```bash
E2E_OPENAPI=~/projects/traily/backend/internal/adapters/http/openapi.yaml task e2e:contract
```

## Reprise en CI

La CI ne lance pas encore ces tests ; c'est prévu avec le pipeline mobile ([TRA-100](https://linear.app/traily/issue/TRA-100)).

- **`task e2e:contract`** demande Docker, Node et les dépendances du projet, et un accès à GitHub et à quay.io. À lancer à chaque PR : sans cela, personne n'est prévenu d'un changement du backend tant que la commande n'est pas lancée à la main.
- **Le parcours** demande en plus un émulateur, l'APK du development build et le secret `EXPO_PUBLIC_MAPBOX_TOKEN`. L'affichage de la carte sur un émulateur sans carte graphique n'a pas été essayé. Mapbox facture au nombre d'utilisateurs actifs : chaque émulateur neuf peut compter pour un.
