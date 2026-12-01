# Stratégie de cartes hors ligne

> Décision du ticket [TRA-134](https://linear.app/traily/issue/TRA-134), rédigée le 01/12/2026 puis alignée sur le code de [TRA-150](https://linear.app/traily/issue/TRA-150) (PR #19, mergée dans `develop` le même jour). Elle prépare [TRA-130](https://linear.app/traily/issue/TRA-130) (socle offline et synchronisation).
> Les conditions des fournisseurs ont été relues le 01/12/2026 : les vérifier à nouveau avant toute mise en production, car elles changent.

## 1. Décision

**Les cartes hors ligne reposent sur Mapbox** (`@rnmapbox/maps` 10.3.19, `offlineManager`). Le passage des cartes natives à Mapbox a été fait par TRA-150. Le web reste sur `maplibre-gl` et MapTiler, pour le développement seulement, et n'a pas de carte hors ligne.

Le principe : quand un randonneur choisit un sentier, l'app propose de télécharger la carte dans un couloir autour du tracé. Sans réseau, la rando continue sur cette carte. Le reste de la carte n'est pas garanti hors ligne.

Alternatives écartées :

| Option | Raison de l'écarter |
| --- | --- |
| MapLibre + MapTiler (fond d'avant TRA-150) | Le plan gratuit est limité à un usage non commercial (CGU Cloud §1.2). Il n'autorise qu'un « cache personnel temporaire » (§5.7) et interdit le téléchargement en masse des tuiles (§6.3) ainsi que l'export (§6.2). Un vrai hors ligne demanderait un accord écrit, donc un plan Custom sans prix public. |
| Tuiles PMTiles régionales hébergées sur notre stockage objet | C'était la piste de la roadmap. Elle suppose de produire, d'héberger et de mettre à jour nous-mêmes un extrait OpenStreetMap, avec son style et son relief. C'est un travail d'infrastructure qui n'est prévu nulle part, alors que Mapbox fournit déjà le téléchargement. |

## 2. Conditions vérifiées

| Point | Ce que disent les sources | Source |
| --- | --- | --- |
| Facturation | SDK mobile facturé au nombre d'utilisateurs actifs par mois (MAU). Gratuit jusqu'à 25 000 MAU, puis 4 $ les 1 000 MAU jusqu'à 125 000. | [mapbox.com/pricing](https://www.mapbox.com/pricing) |
| Téléchargements hors ligne | Inclus dans la facturation MAU : un téléchargement ne coûte rien de plus qu'un utilisateur actif. (D'anciennes pages des SDK legacy disaient l'inverse. Elles ne concernent pas le SDK v11, le seul que prend en charge `@rnmapbox/maps` 10.3, en version 11.33.0 par défaut.) | [Mobile offline](https://docs.mapbox.com/help/dive-deeper/mobile-offline/) |
| Limite de volume | 750 « tile packs » uniques au plus sur l'appareil. Au-delà, le SDK refuse de charger une nouvelle région. | [Offline concepts](https://docs.mapbox.com/android/maps/guides/offline/concepts/) |
| Découpage en packs | Le SDK télécharge des packs et non des tuiles isolées : zooms 6 à 10 (341 tuiles, sous une tuile du zoom 6, soit des centaines de km), 11 à 14 (85 tuiles), 15 à 16 (320 tuiles). Une région qui commence au zoom 10 récupère donc aussi les zooms 6 à 9 sur une large zone. | idem |
| Stockage | Aucune limite de taille par défaut. Un plafond se règle par l'option `disk-quota` du TileStore, exposée par `TileStore.shared().setOption(...)` dans `@rnmapbox/maps`. Avec un plafond, l'éviction commence dès 50 % de celui-ci (SDK ≥ 11.2, donc notre cas) en supprimant d'abord les packs qui expirent le plus tôt. Au-delà du plafond, le TileStore refuse tout nouveau pack. | idem ; source `@rnmapbox/maps` v10.3.19 (`TileStore.ts`) |
| Mise à jour | Les cartes hors ligne ne se mettent pas à jour seules. Il faut recharger la région avec `acceptExpired: false`. | [Manage offline data](https://docs.mapbox.com/android/maps/guides/offline/manage-offline-data/) |
| Redistribution | Les données hors ligne ne peuvent être ni préchargées dans l'app, ni intégrées au bundle, ni redistribuées : chaque appareil télécharge les siennes. | [Offline concepts](https://docs.mapbox.com/android/maps/guides/offline/concepts/), section Limits |
| Fin de licence | Si le compte est fermé ou suspendu, tout contenu téléchargé doit être détruit. Les CGU ne fixent aucune durée de conservation ni règle de préchargement propre au hors ligne. Les Product Terms (PDF du 20/10/2026) n'ont pas été lues : à faire avec la configuration du compte. | [mapbox.com/legal/tos](https://www.mapbox.com/legal/tos) |
| Attribution | Logo Mapbox et attribution toujours visibles, affichés par la carte elle-même, en ligne comme hors ligne. L'écran Crédits les liste. | `CLAUDE.md` du Client |
| Satellite et tuiles d'altitude | Sans moyen de paiement sur le compte Mapbox, l'imagerie satellite et les tuiles d'altitude (3D) répondent 429 : leur téléchargement échoue. Si `outdoors-v12` (fond Relief) tire lui aussi les tuiles d'altitude pour son ombrage, le fond Relief échouerait aussi : à vérifier avec le compte. | description de la PR #19 |

Ce que fait réellement `offlineManager.createPack` dans `@rnmapbox/maps` 10.3.19 (lu dans le code natif Android et iOS) :

- il utilise la nouvelle API (style pack + tile region dans le TileStore), pas l'ancienne `OfflineRegion` ;
- il charge toujours avec `acceptExpired: true` : recréer une région déjà présente ne rafraîchit jamais ses tuiles expirées ;
- il charge avec `networkRestriction: NONE` : la restriction au Wi-Fi doit donc être faite par l'app, ce que fait TRA-150 (section 4) ;
- `setTileCountLimit` ne règle que l'ancienne API : il n'a aucun effet sur ces régions.

## 3. Couverture

Valeurs retenues, telles qu'implémentées par TRA-150 (`src/features/map/services/offline-trail-plan.ts`) :

- **Zone** : un couloir de 500 m autour du tracé (`OFFLINE_MARGIN_M`), qui laisse de la place pour un détour.
- **Fond hors ligne** : un seul, choisi par le randonneur la première fois puis mémorisé (Paramètres > Cartes hors ligne). Relief (`outdoors-v12`, vectoriel) du zoom 6 au zoom 16, ou Satellite (`satellite-streets-v12`) du zoom 10 au zoom 15 : le satellite s'arrête plus tôt dans les deux sens pour rester léger, au prix d'un horizon flou et d'un détail moindre de près.
- **3D** : si l'interrupteur « Relief 3D » est actif, un pack de plus avec les tuiles d'altitude du zoom 6 au zoom 12, partagé par les deux fonds.
- **Taille** : mesurée par Lucas autour d'Annecy, environ 50 Mo en Relief, 100 à 150 Mo en Satellite et 30 Mo de plus pour la 3D (`OFFLINE_MAP_SIZES`). Un sentier proche d'un autre déjà téléchargé coûte bien moins, car les packs des petits zooms sont partagés.

Ce que l'estimation de TRA-134 (script de comptage des tuiles et des packs) a ajouté :

- la limite de 750 packs est loin : un sentier en prend de 3 à 19 selon sa longueur ;
- la taille croît surtout avec la longueur du sentier et avec le satellite. Un sentier linéaire de 25 km en Satellite peut dépasser largement les mesures faites sur les sentiers d'Annecy, plus courts. C'est à mesurer (TRA-149).

## 4. Déclenchement

Implémenté par TRA-150 :

1. **Proposition au choix du sentier** : quand on choisit un sentier dont la carte n'est pas sur le téléphone, un panneau propose de la télécharger (`OfflineMapOffer`). La première fois, on choisit le fond avec un aperçu et une taille indicative. On peut donc préparer sa rando chez soi, en Wi-Fi, en choisissant le sentier à l'avance.
2. **« Plus tard »** laisse un bouton dans la carte « rando en cours ».
3. **Réseau** : Wi-Fi seulement par défaut, ou Wi-Fi et données mobiles (Paramètres > Cartes hors ligne). L'app vérifie le réseau avec `expo-network` avant de lancer le téléchargement, puis attend le bon réseau.
4. Lâcher le sentier ou changer de réseau arrête le téléchargement. Ce qui est déjà téléchargé reste disponible.

Reste ouvert : on ne peut pas télécharger un sentier sans le choisir pour la rando (par exemple depuis la fiche, pour plusieurs sentiers à la suite). Ce n'est pas nécessaire au MVP.

## 5. Stockage

Implémenté par TRA-150 :

- **8 packs au plus** (`MAX_OFFLINE_PACKS`), soit trois ou quatre sentiers avec la 3D. Au-delà, l'app supprime les moins récemment **utilisés** (dernière fois où la carte s'est affichée comme disponible), jamais ceux du sentier demandé.
- **Paramètres > Cartes hors ligne** : fond téléchargé, réseau, espace utilisé, suppression de toutes les cartes.
- Pas de plafond `disk-quota` sur le TileStore. C'est le bon choix : ce plafond supprimerait lui-même des packs dès 50 % et bloquerait les téléchargements au-delà (section 2).

Écarts restants, mineurs :

- la limite compte des packs et non des Mo : huit packs Satellite de longs sentiers peuvent dépasser le giga, à confronter aux 500 Mo recommandés pour le cache (HARDWARE_REQUIREMENTS.md du repo Docs) une fois les tailles mesurées ;
- pas de suppression carte par carte, seulement en bloc.

## 6. Mise à jour

Implémenté par TRA-150 :

- une carte **inutilisée depuis 7 jours** est supprimée au lancement suivant (`OFFLINE_MAP_EXPIRY_MS`) : on garde la carte d'une rando prochaine, pas indéfiniment ;
- les cartes d'une ancienne version du découpage (`PACK_VERSION`) sont supprimées et retéléchargées à la demande.

Écart restant : une carte utilisée au moins une fois par semaine n'est **jamais rafraîchie**, puisque `createPack` charge avec `acceptExpired: true`. Sur un sentier, une carte un peu ancienne reste utilisable : c'est un point de qualité, pas un blocage. Piste possible : le mode `tileStoreUsageMode: readAndUpdate`, qui met à jour les packs périmés pendant que la carte est affichée.

Point à surveiller : avec 7 jours, une carte téléchargée deux semaines avant une rando aura disparu le jour J si on ne l'a pas rouverte entre-temps.

## 7. États visibles et limites

| Situation | Ce que voit le randonneur |
| --- | --- |
| Téléchargement en cours | « Carte hors ligne : 42 % » dans la carte « rando en cours » |
| Région prête | « Carte disponible hors ligne » |
| Pas de réseau, carte prête | la carte d'accueil affiche le fond téléchargé, quel que soit le fond choisi (`useOfflineBaseMap`) |
| Échec (réseau coupé, 429) | état d'échec dans la carte « rando en cours » |
| Sortie du couloir de 500 m | la carte devient vide ou floue autour du randonneur ; le tracé et la position restent affichés, car ils ne dépendent pas des tuiles |

Limites assumées :

- **Web** : aucune carte hors ligne. Le web ne sert qu'au développement.
- **iOS** : jamais testé sur un appareil (signalé dans la PR #19).
- **Hors des sentiers téléchargés**, la carte d'exploration n'est pas garantie hors ligne : seul le cache ambiant de Mapbox, sans garantie de durée, peut en afficher une partie.

## 8. Dépendances

- **Compte Mapbox** : moyen de paiement (sinon le satellite et la 3D répondent 429), jeton public restreint à l'app, Product Terms à relire.
- **TRA-130** : une carte hors ligne ne sert que si les données du sentier sont là aussi. Le socle offline doit persister, pour chaque sentier téléchargé, son tracé, ses points d'intérêt et ce qu'affiche la fiche : aujourd'hui, ces données restent en mémoire. TRA-150 a déjà ajouté `expo-network` et un état réseau (`useNetworkState`) : TRA-130 peut s'appuyer dessus pour la détection réseau et le bandeau « hors ligne » au lieu de refaire la sienne.
- **Backend** : aucun rôle dans les cartes hors ligne, puisque les tuiles viennent directement de Mapbox. Il fournit seulement les données des sentiers.

## 9. Tickets de réalisation

Tous assignés à Yohann, liés à TRA-134. TRA-150 ayant livré l'essentiel du téléchargement, du réseau et du stockage, les tickets créés le matin du 01/12 sont recentrés sur ce qui reste.

| Ticket | Ce qui reste |
| --- | --- |
| [TRA-145](https://linear.app/traily/issue/TRA-145) Configurer le compte Mapbox (paiement, jeton, conditions) | la validation par l'équipe est actée dans TRA-150 ; restent le moyen de paiement, la restriction du jeton et la lecture des Product Terms |
| [TRA-146](https://linear.app/traily/issue/TRA-146) Télécharger la carte d'un sentier avant de partir | clos (doublon de TRA-150 : proposition au choix du sentier, Wi-Fi par défaut, fond hors ligne sans réseau) |
| [TRA-147](https://linear.app/traily/issue/TRA-147) Limiter les cartes hors ligne en taille et les supprimer une par une | limite en Mo plutôt qu'en nombre de packs, suppression carte par carte (section 5), après les mesures de TRA-149 |
| [TRA-148](https://linear.app/traily/issue/TRA-148) Rafraîchir les cartes hors ligne et revoir leur délai d'expiration | rafraîchir une carte utilisée régulièrement, et revoir le délai de 7 jours (section 6) |
| [TRA-149](https://linear.app/traily/issue/TRA-149) Tester les cartes hors ligne en coupure réelle sur Android et iOS | inchangé : scénarios de coupure, iOS, tailles mesurées sur un long sentier |

La persistance des données du sentier reste dans [TRA-130](https://linear.app/traily/issue/TRA-130) : un commentaire y renvoie à ce document.
