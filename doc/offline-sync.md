# Données hors ligne et synchronisation

> Ticket [TRA-130](https://linear.app/traily/issue/TRA-130), 02/12/2026. Les cartes hors ligne sont un sujet à part : voir « Cartes hors ligne » dans le [`CLAUDE.md`](../CLAUDE.md).

En rando, le réseau disparaît souvent et le téléphone peut fermer l'app. Deux mécanismes y répondent : ce qui doit rester sur le téléphone est **sauvegardé**, et ce qui doit partir vers le serveur passe par une **file d'envoi**.

## Ce qui est gardé sur le téléphone

Base `expo-sqlite` (`src/lib/db`, fichier `traily.db`). Une base impossible à ouvrir n'empêche pas l'app de démarrer : tout reste alors en mémoire. C'est aussi le cas sur web, réservé au développement.

| Donnée | Table | Règle |
| --- | --- | --- |
| Rando en cours | `hike`, `hike_points`, `hike_fixes` | Une par compte. Sauvegardée quand le sentier ou l'état change, à chaque nouveau point de la trace, et au moins toutes les 30 s pendant la marche. Si l'app est fermée pendant la marche, les positions que le téléphone reçoit encore attendent dans `hike_fixes` et sont ajoutées à la trace à la réouverture, avec le même filtrage. La rando est alors toujours en cours si la dernière position a moins de 2 min. Sinon elle revient **en pause**, au temps de la dernière position ou de la dernière sauvegarde. Dans tous les cas, elle remplace un sentier choisi ou démarré avant la fin du chargement |
| Sentiers choisis | `saved_trails` | Les 20 derniers, avec tracé, points d'intérêt et textes. Les photos ne sont pas téléchargées |
| Envois en attente | `sync_actions` | Jusqu'à leur succès. Les fichiers des photos sont dans le dossier `photo-outbox/` |

Pour changer le schéma, **ajouter** une entrée à `MIGRATIONS` (`src/lib/db/migrations.ts`), sans modifier les précédentes. Aucun jeton dans cette base.

## La file d'envoi

`src/lib/sync` envoie les actions une à une, de la plus ancienne à la plus récente. Une action n'est effacée qu'une fois envoyée. La file repart à l'ouverture de l'app, à son retour au premier plan, au retour du réseau, à l'ajout d'une action et à l'échéance du prochain essai. Rien ne part quand l'app est fermée.

Chaque action appartient à un compte : elle ne part jamais sur un autre, et attend sa reconnexion.

### Échecs et conflits

| Cas | Réaction |
| --- | --- |
| Pas de réponse (réseau coupé, délai dépassé) | La file s'arrête, puis repart au retour du réseau ou après un délai. L'action suivante passe alors en premier, pour qu'un envoi qui expire toujours ne bloque pas les autres |
| 408, 5xx, erreur inconnue | Nouvel essai après 2 s, puis le double à chaque fois, 5 min au plus, avec une part de hasard. Pas de limite d'essais |
| 429 | Nouvel essai après `Retry-After`, sinon comme ci-dessus |
| 401, compte banni | La file s'arrête jusqu'au prochain déclencheur. Rien n'est perdu |
| Autre 4xx | L'action est refusée : gardée, signalée sur la carte, relancée par « Réessayer ». Celles qui en dépendent attendent |
| L'objet existe déjà avec cet identifiant | C'est un succès : le gestionnaire doit le traiter ainsi |

Aucun écran ne modifie hors ligne un objet qui existe déjà sur le serveur : il n'y a donc pas de conflit de modification à régler.

Le bandeau `SyncBanner`, sur la carte, indique l'absence de réseau (après 2 s), le nombre d'envois en attente et les envois refusés.

### Photos

Demande d'envoi (`POST /photos`), envoi du fichier vers le stockage, puis confirmation. L'identifiant donné par le serveur est noté dès la première étape. Après une coupure, l'app **confirme d'abord** cet identifiant :

- 200 : le fichier était arrivé, c'est fini ;
- 409 (pas de fichier) ou 404 (demande supprimée par le serveur après 24 h) : elle recommence une demande. L'ancienne, jamais confirmée, est supprimée par le serveur.

Une photo n'est donc jamais confirmée deux fois.

L'envoi du fichier peut être lent tant qu'il avance. Sans progrès pendant 60 s, ou après 14 min (l'URL expire à 15), il est annulé et repris plus tard. Un fichier illisible n'est pas une coupure : la photo passe « en échec » et les suivantes partent.

Si la base ne s'ouvre pas, les photos des lancements précédents restent dans leur dossier sans partir : rien ne dit alors à quel compte elles sont, ni ce que le serveur a déjà. Elles partent à un lancement où la base s'ouvre.

**Limite connue** : le serveur ne donne l'espèce trouvée par l'IA qu'à la première confirmation. Si cette réponse se perd, la photo est bien enregistrée, mais l'app n'affiche pas l'espèce.

### Ajouter un type d'action

1. Écrire le gestionnaire dans la feature. Il peut être rejoué pour un objet que le serveur a déjà : il ne doit pas le créer deux fois. Appeler `checkActive()` avant chaque requête.
2. L'enregistrer avant `useSyncTriggers` dans `app/(app)/_layout.tsx`, comme `usePhotoSync`.
3. Ajouter les actions avec `syncEngine.enqueue`.

Exemple pour une session de rando (TRA-80), dont le contrat est dans TRA-93 : le téléphone crée l'identifiant, et `PUT /trail-sessions/{id}` peut être rejoué.

```ts
syncEngine.registerHandler("hike-start", async (action, { checkActive }) => {
    checkActive();
    await apiClient.request(`/trail-sessions/${sessionId(action)}`, {
        method: "PUT",
        body: action.payload,
    });
});

await syncEngine.enqueue({ id: startId, kind: "hike-start", payload });
// Sent only once the session exists on the server.
await syncEngine.enqueue({ id: photoId, kind: "photo", payload: { name }, dependsOn: startId });
```

L'identifiant d'une action est unique dans la file : la création et la fin d'une même session sont deux actions, donc deux identifiants. `HikeSession` est sauvegardée en entier : un identifiant de session ajouté à ce type survit aux redémarrages sans changer la base.

## Pas encore fait

- Envoi quand l'app est fermée.
- Sauvegarde des sentiers seulement consultés : à brancher sur `savedTrails.save` quand les sentiers viendront de l'API (TRA-82). Les sentiers fictifs actuels sont déjà dans l'app.
