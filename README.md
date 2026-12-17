# Mémo.ries

Un journal intime qui tient dans une page web : une page par jour, datée et numérotée.

- **Écrire** : chaque page accueille plusieurs notes, rangées par genre (journée, ressenti, idée, réflexion).
- **Retrouver** : calendrier, sommaire, recherche dans tout le texte, filtre par genre, rappel « ce jour-là ».
- **Cinq ambiances** au choix dans Réglages : Iris (par défaut, en tableau de bord), carnet de musicien, carnet papier, studio de nuit, minimal.
- **Garder** : les pages sont enregistrées sur l'appareil, et synchronisées avec un dépôt GitHub **privé** (un fichier Markdown par jour, dans `pages/AAAA/AAAA-MM-JJ.md`).
- **Exporter** : tout le journal en un seul fichier texte, ou une sauvegarde complète réimportable.

Ce dépôt ne contient que l'appli. Aucun texte du journal n'y est stocké.

## Connecter le dépôt privé

1. Créer un dépôt **privé** (par exemple `journal-pages`).
2. Créer un jeton sur GitHub › Settings › Developer settings › Fine-grained tokens, limité à ce dépôt, avec le droit **Contents : Read and write**.
3. Dans l'appli : Réglages › Synchronisation GitHub, renseigner le nom d'utilisateur, le dépôt et le jeton.

Le jeton reste sur l'appareil. Il faut le saisir une fois par appareil.

## Lancer en local

```
python -m http.server 8765
```

puis ouvrir http://localhost:8765
