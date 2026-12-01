# Stratégie de cartes hors ligne

> Décision du ticket [TRA-134](https://linear.app/traily/issue/TRA-134), rédigée le 01/12/2026. Elle prépare [TRA-130](https://linear.app/traily/issue/TRA-130) (socle offline et synchronisation).
> Les conditions des fournisseurs ont été relues le 01/12/2026 : les vérifier à nouveau avant toute mise en production, car elles changent.
> Le « POC » cité plus bas est la branche `poc/mapbox` de Lucas telle qu’elle était le 01/12/2026 au matin. Lucas la termine et ouvre sa PR vers `develop` le même jour : les noms, valeurs et comportements repris ici (sections 1 et 3 à 7) sont à revérifier contre cette PR.

## 1. Décision

**Les cartes hors ligne reposent sur Mapbox**, avec le téléchargement par sentier écrit par Lucas sur la branche `poc/mapbox` : `@rnmapbox/maps` 10.3.19, `offlineManager`, une région par sentier, par fond et par 3D (`trail-<id>-<mode>[-3d]`).

Le principe : quand un randonneur prépare un sentier, l'app télécharge la carte dans un couloir autour du tracé. Sans réseau, la rando continue sur cette carte. Le reste de la carte n'est pas garanti hors ligne.

Alternatives écartées :

| Option | Raison de l'écarter |
| --- | --- |
| MapLibre + MapTiler (fond actuel de `develop`) | Le plan gratuit est limité à un usage non commercial (CGU Cloud §1.2). Il n'autorise qu'un « cache personnel temporaire » (§5.7) et interdit le téléchargement en masse des tuiles (§6.3) ainsi que l'export (§6.2). Un vrai hors ligne demanderait un accord écrit, donc un plan Custom sans prix public. |
| Tuiles PMTiles régionales hébergées sur notre stockage objet | C'était la piste de la roadmap. Elle suppose de produire, d'héberger et de mettre à jour nous-mêmes un extrait OpenStreetMap, avec son style et son relief. C'est un travail d'infrastructure qui n'est prévu nulle part, alors que Mapbox fournit déjà le téléchargement. |

Ce choix suppose que l'équipe valide le passage à Mapbox (voir 8 et le ticket correspondant). Tant que ce n'est pas fait, cette stratégie reste une proposition.

## 2. Conditions vérifiées

| Point | Ce que disent les sources | Source |
| --- | --- | --- |
| Facturation | SDK mobile facturé au nombre d'utilisateurs actifs par mois (MAU). Gratuit jusqu'à 25 000 MAU, puis 4 $ les 1 000 MAU jusqu'à 125 000. | [mapbox.com/pricing](https://www.mapbox.com/pricing) |
| Téléchargements hors ligne | Inclus dans la facturation MAU : un téléchargement ne coûte rien de plus qu'un utilisateur actif. (D'anciennes pages des SDK legacy disaient l'inverse : elles ne concernent pas le SDK v11, le seul que prend en charge `@rnmapbox/maps` 10.3, en version 11.33.0 par défaut.) | [Mobile offline](https://docs.mapbox.com/help/dive-deeper/mobile-offline/) |
| Limite de volume | 750 « tile packs » uniques au plus sur l'appareil. Au-delà, le SDK refuse de charger une nouvelle région. | [Offline concepts](https://docs.mapbox.com/android/maps/guides/offline/concepts/) |
| Découpage en packs | Le SDK télécharge des packs et non des tuiles isolées : zooms 6 à 10 (341 tuiles, sous une tuile du zoom 6), 11 à 14 (85 tuiles), 15 à 16 (320 tuiles). Une région aux zooms 10 à 16 récupère donc aussi les zooms 6 à 9. | idem |
| Stockage | Aucune limite de taille par défaut. Un plafond se règle par l'option `disk-quota` du TileStore, exposée par `TileStore.shared().setOption(...)` dans `@rnmapbox/maps`. Avec un plafond, l'éviction commence dès 50 % de celui-ci (SDK ≥ 11.2, donc notre cas) en supprimant d'abord les packs qui expirent le plus tôt, et au-delà du plafond le TileStore refuse tout nouveau pack. Mapbox estime un pack à « des dizaines ou centaines de Mo ». | idem ; source `@rnmapbox/maps` v10.3.19 (`TileStore.ts`) |
| Mise à jour | Les cartes hors ligne ne se mettent pas à jour seules. Il faut recharger la région avec `acceptExpired: false`. | [Manage offline data](https://docs.mapbox.com/android/maps/guides/offline/manage-offline-data/) |
| Redistribution | Les données hors ligne ne peuvent être ni préchargées dans l'app, ni intégrées au bundle, ni redistribuées : chaque appareil télécharge les siennes. | [Offline concepts](https://docs.mapbox.com/android/maps/guides/offline/concepts/), section Limits |
| Fin de licence | Si le compte est fermé ou suspendu, tout contenu téléchargé doit être détruit. Les CGU ne fixent aucune durée de conservation ni règle de préchargement propre au hors ligne. Les Product Terms (PDF du 20/10/2026) n'ont pas été lues : à faire lors de la validation du compte. | [mapbox.com/legal/tos](https://www.mapbox.com/legal/tos) |
| Attribution | Logo Mapbox et attribution toujours visibles, affichés par la carte elle-même, en ligne comme hors ligne. L'écran Crédits les liste. | `CLAUDE.md` de `poc/mapbox` |
| Satellite et tuiles d'altitude | Sans moyen de paiement sur le compte Mapbox, l'imagerie satellite et les tuiles d'altitude (3D) répondent 429 : leur téléchargement échoue. Si `outdoors-v12` (fond Relief) tire lui aussi les tuiles d'altitude pour son ombrage, le fond garanti échouerait aussi : à vérifier dans TRA-149. | constaté par Lucas, `CLAUDE.md` de `poc/mapbox` |

Ce que fait réellement `offlineManager.createPack` dans `@rnmapbox/maps` 10.3.19 (lu dans le code natif Android et iOS) :

- il utilise la nouvelle API (style pack + tile region dans le TileStore), pas l'ancienne `OfflineRegion` ;
- il charge toujours avec `acceptExpired: true` : recréer une région déjà présente ne rafraîchit jamais ses tuiles expirées ;
- il charge avec `networkRestriction: NONE` : rien n'empêche un téléchargement en données mobiles ;
- `setTileCountLimit` ne règle que l'ancienne API : il n'a aucun effet sur ces régions.

## 3. Couverture

- **Zone** : un couloir de 500 m autour du tracé (`OFFLINE_MARGIN_M`), qui laisse de la place pour un détour, comme dans le POC.
- **Zooms** : de 10 (vue d'ensemble) à 16 (détail du sentier), comme dans le POC. Au-delà, la carte agrandit les tuiles du zoom 16. Les packs ajoutent d'eux-mêmes les zooms 6 à 9 autour de la région.
- **Fonds** : le fond Relief (`outdoors-v12`, vectoriel) est le **fond hors ligne garanti** : il est toujours téléchargé, à plat. Satellite (`satellite-streets-v12`) et la 3D (`mapbox-terrain-dem-v1`, jusqu'au zoom 14) s'ajoutent seulement si le randonneur les utilise et que le téléphone est en Wi-Fi. *Changement par rapport au POC*, qui ne télécharge que le fond affiché : sans réseau, un randonneur en Satellite dont la région satellite a échoué n'avait aucune carte.

Estimation par sentier, avec la marge et les zooms du POC. Le script jetable compte les tuiles et les packs à partir de tracés synthétiques autour d'Annecy. Les tailles moyennes de tuile sont **des hypothèses** (vecteur 40 Ko, satellite 60 Ko, relief 30 Ko), à mesurer sur un appareil (ticket « Tester les cartes hors ligne en coupure réelle »).

| Sentier type | Packs (6-10 / 11-14 / 15-16) | Tuiles téléchargées | Relief | Satellite (avec ses routes) | + 3D |
| --- | --- | --- | --- | --- | --- |
| Court, 3,2 km aller-retour | 3 (1/1/1) | ~750 | ~30 Mo | ~75 Mo | +12 Mo |
| Boucle de 11 à 20 km | 7 (1/2/4) | ~1 800 | ~70 Mo | ~175 Mo | +15 Mo |
| Linéaire de 25 km | 19 (1/6/12) | ~4 700 | ~180 Mo | ~460 Mo | +25 Mo |

Ce qu'on en tire :

- la limite de 750 packs est loin : un sentier en prend 3 à 19, et les packs des zooms 6 à 10 sont partagés entre sentiers voisins ;
- le **satellite** est le vrai poste de coût : un seul long sentier peut approcher les 500 Mo prévus pour toute l'app (HARDWARE_REQUIREMENTS.md). Les six régions satellite du POC peuvent dépasser le giga, et même six régions Relief d'une boucle de 20 km font environ 420 Mo. D'où un fond garanti léger et un budget en taille plutôt qu'en nombre de régions (section 5).

## 4. Déclenchement

1. **Téléchargement anticipé** depuis la fiche rando, par un bouton « Disponible hors ligne » : on prépare sa rando chez soi, en Wi-Fi. *Absent du POC*, qui ne télécharge qu'au moment où l'on choisit le sentier pour la rando, souvent déjà sur le parking sans réseau.
2. **Téléchargement automatique** dès que le sentier est choisi pour la rando, comme dans le POC, s'il reste du réseau. Une région déjà complète n'est que vérifiée.
3. **Réseau** : le fond Relief se télécharge aussi en données mobiles (de 30 à 180 Mo). Satellite et 3D attendent le Wi-Fi, sauf accord explicite du randonneur. `createPack` ne sait pas restreindre le réseau : l'app vérifie le type de connexion avant de lancer le téléchargement, avec la détection réseau de TRA-130 (`expo-network`). Conséquence à assumer : le POC affiche par défaut Satellite avec la 3D, donc un randonneur qui ne passe jamais par le Wi-Fi n'aura hors ligne que le fond Relief à plat. Le fond affiché par défaut ne change pas ; la bascule de la section 7 couvre ce cas. L'économie de batterie du POC (`SAVER_PROFILE`), qui impose déjà Relief à plat, est cohérente avec ce fond garanti.
4. Lâcher le sentier met le téléchargement en pause (comportement du POC, conservé) : ce qui est déjà téléchargé reste disponible.

## 5. Stockage

- **Budget cartes** : 300 Mo par défaut, **géré par l'app** et non par le plafond `disk-quota` du TileStore. Ce plafond est écarté : dès 50 % il supprime lui-même des packs, potentiellement ceux d'un sentier téléchargé ou en cours, et au-delà il bloque tout téléchargement. Le reste des 500 Mo recommandés va à SQLite et aux photos en attente. *Valeur choisie par défaut, à ajuster une fois les mesures faites sur appareil (TRA-149).*
- **Éviction en taille** : avant un téléchargement, l'app additionne la taille des régions (`completedResourceSize` de chaque région) et supprime les moins récemment **utilisées** jusqu'à faire tenir la nouvelle dans le budget. Le POC supprime au contraire selon la date du premier téléchargement (`savedAt`), et garde six régions quelle que soit leur taille. Six reste un maximum, mais en Satellite, deux ou trois régions de taille moyenne remplissent déjà le budget. La région du sentier en cours n'est jamais supprimée. Une région qui ne tient pas seule dans le budget (long sentier en Satellite) est proposée en Relief seulement.
- **Écran de gestion** dans Paramètres > Carte : liste des cartes hors ligne (sentier, fond, taille, date), suppression une à une ou en bloc, espace utilisé sur le budget.

## 6. Mise à jour

- Une région sert tant qu'elle existe, même ancienne : sur un sentier, une carte un peu vieille vaut mieux que pas de carte.
- **Rafraîchissement** : quand le randonneur rouvre une région de plus de 30 jours, et seulement en Wi-Fi, l'app la recharge pour récupérer les tuiles modifiées. Comme `createPack` force `acceptExpired: true`, il faut soit supprimer puis recréer la région, soit appeler le TileStore autrement (à trancher dans le ticket).
- **Nettoyage** : une région inutilisée depuis 90 jours est supprimée au démarrage de l'app. *Les 30 et 90 jours sont des valeurs par défaut proposées, à valider en équipe.*

## 7. États visibles et limites

| Situation | Ce que voit le randonneur |
| --- | --- |
| Téléchargement en cours | « Carte hors ligne : 42 % » sur la carte de rando (déjà dans le POC) |
| Région prête | « Carte disponible hors ligne » (déjà dans le POC) |
| Échec (réseau coupé, quota plein, 429) | message d'échec et bouton pour réessayer ; si c'est le satellite qui manque, bascule sur le fond Relief hors ligne |
| Pas de réseau et aucune région | bandeau « Hors ligne : carte non téléchargée pour ce sentier » (bandeau commun de TRA-130) |
| Sortie du couloir de 500 m | la carte devient vide ou floue autour du randonneur ; le tracé et la position restent affichés (ils ne dépendent pas des tuiles) |

Limites assumées :

- **Web** : aucune carte hors ligne. Le web ne sert qu'au développement (état `idle` dans le POC).
- **iOS** : jamais testé par le POC, à valider sur appareil.
- **Hors des sentiers téléchargés**, la carte d'exploration n'est pas garantie hors ligne : seul le cache ambiant de Mapbox, sans garantie de durée, peut en afficher une partie.

## 8. Dépendances

- **Intégration de Mapbox dans `develop`** : la PR de Lucas, qui termine `poc/mapbox` (login rétabli, bugs corrigés), doit être mergée d’abord. L’équipe doit aussi valider le coût, et iOS reste à tester. Les tickets ci-dessous partent de ce code et ne le réécrivent pas.
- **Compte Mapbox** : moyen de paiement (sinon satellite et relief répondent 429), jeton public restreint à l'app.
- **TRA-130** : une carte hors ligne ne sert que si les données du sentier sont là aussi. Le socle offline doit persister, pour chaque sentier téléchargé, son tracé, ses points d'intérêt et ce que la fiche affiche. Aujourd'hui, le POC ne garde le tracé qu'en mémoire. Il doit aussi fournir la détection réseau (type de connexion compris) et le bandeau « hors ligne » réutilisés aux sections 4 et 7.
- **Backend** : aucun rôle dans les cartes hors ligne, puisque les tuiles viennent directement de Mapbox. Il fournit seulement les données des sentiers.

## 9. Tickets de réalisation

Tous assignés à Yohann, liés à TRA-134.

| Ticket | Contenu | Dépend de |
| --- | --- | --- |
| [TRA-145](https://linear.app/traily/issue/TRA-145) Valider le passage à Mapbox et configurer le compte | décision d'équipe, Product Terms, moyen de paiement, jeton restreint, PR du POC avec Lucas | — |
| [TRA-146](https://linear.app/traily/issue/TRA-146) Télécharger la carte d'un sentier avant de partir | bouton sur la fiche, fond Relief garanti, Satellite et 3D en Wi-Fi, bascule sur Relief sans réseau (sections 3, 4, 7) | TRA-145, TRA-130 (détection réseau) |
| [TRA-147](https://linear.app/traily/issue/TRA-147) Gérer le stockage des cartes hors ligne | budget de 300 Mo géré par l'app, éviction en taille sur la dernière utilisation, écran Paramètres (section 5) | TRA-145 |
| [TRA-148](https://linear.app/traily/issue/TRA-148) Rafraîchir et nettoyer les cartes hors ligne anciennes | rafraîchissement après 30 jours en Wi-Fi, nettoyage après 90 jours (section 6) | TRA-145 |
| [TRA-149](https://linear.app/traily/issue/TRA-149) Tester les cartes hors ligne en coupure réelle sur Android et iOS | scénarios de coupure, tailles mesurées qui remplacent les estimations (sections 3 et 5) | TRA-145 |

La persistance des données du sentier et la détection réseau restent dans [TRA-130](https://linear.app/traily/issue/TRA-130) : un commentaire y renvoie à ce document.
