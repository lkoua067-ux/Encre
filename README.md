# Encre — version web (installable sur l'iPad)

Une web app : ouverte dans Safari, puis Partager › **Sur l'écran d'accueil**, elle a sa propre icône (logo A, goutte-plume) et s'ouvre en plein écran, sans barre Safari.

## Étape 1 (cette version)
- Page de garde au lancement (logo + « ENCRE »), elle disparaît seule après ~1 s, ou si on la touche.
- Bibliothèque en étagère : créer un carnet (titre, couleur, motif de couverture, papier), chercher par titre.
- Appui long sur un carnet : couverture et titre, dupliquer, supprimer (avec confirmation).
- Éditeur : pages A4 qui défilent, stylo (sensible à la pression du Pencil), surligneur (passe sous l'encre), gomme (trait entier), 6 couleurs, 3 épaisseurs, annuler / rétablir, ajouter une page.
- Le Pencil écrit, le doigt fait défiler. « Écrire au doigt : oui » permet d'écrire au doigt.
- Enregistrement automatique sur l'iPad (IndexedDB), moins d'une seconde après le dernier trait.
- Hors ligne une fois installée (uniquement quand la page est servie en https).

## À savoir
- Les carnets sont rangés dans l'app installée sur l'écran d'accueil. Safari et l'icône n'ont **pas** le même stockage : utilise toujours l'icône.
- Supprimer l'icône de l'écran d'accueil efface ses carnets.
- Une nouvelle version mise en ligne s'affiche au **lancement suivant** de l'app.
- Pas encore : zoom, dossiers, lasso, texte, images, templates, PDF, recherche dans les pages, sauvegarde (étapes suivantes, dans cet ordre).

## Tester sur le Mac
```bash
python3 -m http.server 8765 --directory encre-web
```
puis ouvrir http://localhost:8765.

## Fichiers
- `index.html`, `styles.css` : écrans et design « Étagère pop »
- `js/main.js` : démarrage, page de garde
- `js/library.js` : bibliothèque
- `js/editor.js` : éditeur, gestes du Pencil, annuler, enregistrement
- `js/ink.js` : dessin du papier et des traits
- `js/db.js` : stockage local
- `sw.js`, `manifest.webmanifest`, `icons/` : installation et hors ligne
