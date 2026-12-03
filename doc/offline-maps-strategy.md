# Cartes hors ligne : décision et conditions

> Ticket [TRA-134](https://linear.app/traily/issue/TRA-134), 01/12/2026, mis à jour le 03/12/2026. Le fonctionnement des cartes hors ligne (téléchargement, réseau, stockage, nettoyage) est décrit dans le [`CLAUDE.md`](../CLAUDE.md) et le code de [TRA-150](https://linear.app/traily/issue/TRA-150) (PR #19, mergée dans `develop`) ; ce document n'en garde que ce que le code ne dit pas : pourquoi Mapbox, sous quelles conditions, et les pièges de l'API.
> Coût, volume et redistribution relus le 03/12/2026, le reste le 01/12/2026 : les revérifier avant toute mise en production.

## Décision

Les cartes hors ligne reposent sur **Mapbox** (`@rnmapbox/maps` 10.3, SDK Mapbox v11), comme les cartes natives depuis TRA-150. Chaque appareil télécharge la carte d'un couloir autour du sentier choisi.

Écartés :

- **MapTiler** (fond d'avant TRA-150) : le plan gratuit est limité à un usage non commercial (CGU Cloud §1.2). Il n'autorise qu'un « cache personnel temporaire » (§5.7) et interdit le téléchargement en masse (§6.3) et l'export (§6.2). Un vrai hors ligne passerait par un plan Custom, sans prix public.
- **Tuiles PMTiles hébergées par nos soins** : il faudrait produire, héberger et mettre à jour un extrait OpenStreetMap avec son style et son relief. C'est un travail d'infrastructure prévu nulle part.

## Conditions Mapbox vérifiées

| Point | Ce que disent les sources | Source |
| --- | --- | --- |
| Coût | Facturation au nombre d'utilisateurs actifs par mois (MAU) : gratuit jusqu'à 25 000, puis 4 $ les 1 000 jusqu'à 125 000. | [mapbox.com/pricing](https://www.mapbox.com/pricing) |
| Téléchargements hors ligne | Inclus dans les MAU : rien de plus à payer. (D'anciennes pages des SDK legacy disent l'inverse ; elles ne concernent pas le SDK v11.) | [Mobile offline](https://docs.mapbox.com/help/dive-deeper/mobile-offline/) |
| Volume | 750 « tile packs » au plus sur l'appareil ; au-delà, le SDK refuse toute nouvelle région. Un sentier en prend quelques-uns à une vingtaine. | [Offline concepts](https://docs.mapbox.com/android/maps/guides/offline/concepts/) |
| Découpage | Mapbox télécharge des packs bien plus larges que le sentier (zooms 6 à 10 sous une tuile du zoom 6, soit des centaines de km), partagés entre sentiers voisins. | idem |
| Redistribution | Les données hors ligne ne peuvent être ni préchargées dans l'app, ni intégrées au bundle, ni redistribuées. | idem, section Limits |
| Fin de licence | Compte fermé ou suspendu : tout contenu téléchargé doit être détruit. Les Product Terms (PDF du 20/10/2026) restent à lire. | [mapbox.com/legal/tos](https://www.mapbox.com/legal/tos) |
| Moyen de paiement | Sans moyen de paiement sur le compte, l'imagerie satellite et les tuiles d'altitude répondent 429 : leur téléchargement échoue. À vérifier si le fond Relief en dépend aussi. | PR #19 |
| Attribution | Logo et attribution Mapbox toujours visibles, en ligne comme hors ligne (affichés par la carte). | `CLAUDE.md` |

## Pièges de `offlineManager.createPack`

Lu dans le code natif Android et iOS de `@rnmapbox/maps` 10.3.19 :

- **Aucun rafraîchissement** : les packs sont chargés avec `acceptExpired: true`. Recréer une région déjà présente ne met jamais ses tuiles à jour. Le SDK Mapbox sait le faire (`acceptExpired: false` ou `tileStoreUsageMode: readAndUpdate`), mais `@rnmapbox/maps` n'expose ni l'un ni l'autre : il faudrait un patch natif ou une évolution de la bibliothèque.
- **Suppression différée** : `deletePack` détache les tuiles de la région, mais le SDK ne les efface que plus tard, lors de son nettoyage ([doc Mapbox](https://docs.mapbox.com/android/maps/guides/offline/manage-offline-data/)). La place n'est donc pas forcément libérée tout de suite, et supprimer puis retélécharger une carte ne garantit pas des tuiles à jour.
- **Aucune limite réseau** : `networkRestriction: NONE`. La restriction au Wi-Fi est à la charge de l'app (c'est ce que fait TRA-150 avec `expo-network`).
- **`setTileCountLimit` sans effet** : il ne règle que l'ancienne API `OfflineRegion`, pas les régions du TileStore.
- **Ne pas poser de plafond `disk-quota` sur le TileStore** : dès 50 % du plafond, le SDK supprime lui-même des packs (potentiellement ceux d'un sentier téléchargé), et au-delà il refuse tout téléchargement. Une limite de stockage doit être gérée par l'app.

## Suites

- Compte Mapbox d’équipe (moyen de paiement, jetons séparés pour le développement et la version publiée, Product Terms ; un jeton public ne peut pas être restreint à une app mobile, seulement au web) : [TRA-145](https://linear.app/traily/issue/TRA-145).
- Gestion des cartes (limite en Mo, suppression carte par carte, rafraîchissement, délai de 7 jours) : [TRA-147](https://linear.app/traily/issue/TRA-147), basse priorité.
- Test sur iOS : [TRA-149](https://linear.app/traily/issue/TRA-149).

## Lien avec les données hors ligne (TRA-130)

[TRA-130](https://linear.app/traily/issue/TRA-130) ([PR #23](https://github.com/Traily-org/Client/pull/23), qui ajoute `doc/offline-sync.md`) garde sur le téléphone les données du sentier et la rando en cours, dans une base `expo-sqlite`. Les cartes n'y sont pas : elles restent dans le stockage de Mapbox, gérées par TRA-150. Les deux sont indépendants et ne partagent que la lecture du réseau par `expo-network`.

| | Données du sentier (TRA-130) | Carte du sentier (TRA-150) |
| --- | --- | --- |
| Enregistrement | automatique, quand le sentier est choisi | quand le randonneur accepte le téléchargement |
| Contenu | tracé, points d'intérêt, textes (pas les photos) | fond Relief ou Satellite, et relief 3D |
| Conservation | 20 derniers sentiers choisis | 8 paquets au plus, 7 jours sans usage au plus |

Un sentier peut donc rester disponible hors ligne sans son fond de carte : carte jamais téléchargée, ou déjà supprimée.
