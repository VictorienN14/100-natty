# 100 % Natty

Suivi personnel des repas : calories, protéines, glucides, lipides, fibres, vitamines et minéraux.

Ce dépôt contient **uniquement le code**. Les repas, fiches et plats sont stockés dans un dépôt GitHub
**privé** séparé, lu avec un jeton enregistré sur chaque appareil.

## Sources des données nutritionnelles

- **Ciqual 2025** (Anses) pour les aliments bruts et plats courants : `ciqual.json`, généré par
  `tools/build_ciqual.py` à partir du fichier Excel officiel.
  Anses. 2025. Table de composition nutritionnelle des aliments Ciqual. https://ciqual.anses.fr/
- **Open Food Facts** pour les produits emballés (scan du code-barres), base libre sous licence ODbL.
- Fiches personnelles (photo de l'étiquette, lecture automatique facultative par l'API Claude).

Lecteur de codes-barres : [ZXing](https://github.com/zxing-js/library) (licence Apache 2.0), dans `vendor/`.

## Mettre à jour l'application

Modifier les fichiers, incrémenter `CACHE` dans `sw.js`, puis pousser sur `main`.
GitHub Pages republie le site en une à deux minutes.
