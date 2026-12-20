# CLAUDE.md : portfolio BTS SIO SISR de Kevin Haroutunian

Ce fichier donne à Claude le contexte du projet. Le README.md décrit le site en détail : le lire aussi.

## Le projet
- Portfolio de Kevin Haroutunian, 2e année de BTS SIO option SISR à l'ESTIAM Paris, en alternance chez Tenexa.
- Sert pour l'examen du BTS : l'oral de professionnalisation (15 à 30 min) s'appuie sur ce site.
- Site statique HTML / CSS / JavaScript, **sans framework ni bibliothèque**, hébergé sur GitHub Pages (publication automatique à chaque commit sur `main`, `.nojekyll` présent).
- Langue du site et des commits : français.

## Règles à respecter
- **4 onglets** : accueil, projets, veille, contact. Ne pas en ajouter ni en retirer sans demande explicite.
- **Identité visuelle inspirée de GTA 6 / Vice City** : couleurs coucher de soleil (or, orange, rose, violet, turquoise) définies en variables CSS dans `assets/style.css` (`--gold`, `--orange`, `--pink`, `--purple`, `--teal`, `--sunset-text`...). Réutiliser ces variables, ne pas inventer de nouvelles couleurs en dur.
- Modes **jour et nuit** : toute nouvelle section doit fonctionner dans les deux.
- Respecter `prefers-reduced-motion` : toute nouvelle animation doit se couper quand l'option est active.
- Rester sans dépendance : pas de npm, pas de CDN, pas de bibliothèque externe.
- Images : format `.webp`, rangées dans `assets/docs/<nom-du-projet>/`.

## Veille technologique automatique
- `.github/workflows/veille.yml` lance `scripts/veille.py` chaque jour à 05:15 UTC et commite `data/veille.json` sur `main`.
- Le script n'utilise que la bibliothèque standard Python et des sources réutilisables (CERT-FR sous Licence Ouverte 2.0, CISA domaine public).
- **La veille commence au 1er octobre 2026** (`START` dans le script) : ne pas changer cette date.
- **Les articles s'affichent en entier sur le site, sans lien externe** : ne pas ajouter de liens vers les sources dans les articles.
- Ne pas modifier `data/veille.json` à la main : il est réécrit par le workflow chaque jour. Avant de pousser, récupérer la dernière version de `main` pour éviter un conflit avec le commit automatique du matin.

## Organisation
- `index.html` : contenu ; `assets/app.js` : onglets, intro, zoom, thème, affichage de la veille.
- `assets/world.js` (scène 3D WebGL2), `assets/world-lite.js` (version de secours), `assets/film.js` (intro), `assets/map.js` (carte des missions).
- Projets documentés : `assets/docs/mission-1.html` + `Mission 1.pdf` + captures dans `assets/docs/mission-1/`.

## À faire (prévu par Kevin)
- Ajouter ses vrais projets au fur et à mesure qu'ils sont terminés.
- Ajouter son CV et son tableau de synthèse.
- Remplacer l'email provisoire `kevin.haroutunian@example.com` (onglet contact) par son adresse définitive.

## Façon de travailler
- Petites modifications, une tâche à la fois, sur une branche dédiée ; Kevin relit avant de fusionner dans `main`.
- Kevin doit pouvoir expliquer son code à l'oral : expliquer brièvement les choix techniques de chaque modification.
- Tester le rendu localement (`python3 -m http.server`) avant de proposer une modification visuelle.
