# 100 % Natty

Application personnelle de suivi nutritionnel (une page, sans serveur, installable sur iPhone).
Publiée par GitHub Pages depuis la racine de ce dépôt.

## Règle absolue : aucune donnée personnelle dans ce dépôt

Ce dépôt est **public**. Les données (repas, fiches perso, plats, objectifs, poids, photos d'étiquettes)
vivent dans le dépôt privé `100-natty-donnees`, fichier `natty-donnees.json` + dossier `photos/`.
Ne jamais demander ni utiliser l'accès au dépôt de données. Ne jamais écrire de jeton ou de clé API dans le code.

## Structure

- `index.html` : page, styles (clair/sombre), barre d'onglets.
- `app.js` : tout le code (pas d'étape de construction).
  - Données : `{ prefs, foods, recipes, entries, weights, favs }`, chaque élément a un `id` et `u` (horodatage de modif).
    Suppression = `del: true`. `merge()` fusionne deux versions élément par élément (la plus récente gagne) :
    c'est ce qui permet d'écrire depuis le PC et l'iPhone sans conflit.
  - Références : `c:<code Ciqual>`, `f:<id fiche>`, `r:<id plat>`. Les fiches perso passent avant Ciqual
    (`base` masque l'aliment Ciqual corrigé) et avant Open Food Facts (même code-barres).
  - Plats : ingrédients en grammes crus, nombre de portions, poids cuit facultatif (pour saisir en grammes).
  - Lecture d'étiquette : API Claude directement depuis le navigateur (clé saisie dans Réglages, jamais dans le code).
- `ciqual.json` : table Ciqual compacte. Régénérer avec `python3 tools/build_ciqual.py <xlsx> ciqual.json`.
- `vendor/zxing.min.js` : lecteur de codes-barres (Safari iOS n'a pas BarcodeDetector).
- `sw.js`, `manifest.webmanifest`, icônes : application installable.

## Publier

Incrémenter `CACHE` dans `sw.js` (ex. `natty-v2`) à chaque changement, puis pousser sur `main`.

## Compatibilité des données

Le fichier de données porte `version`. Toute évolution de format passe par `migrate()` dans `app.js`,
qui doit relire sans perte les fichiers des versions précédentes.
