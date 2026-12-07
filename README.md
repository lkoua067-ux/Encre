# Encre — version web (installable sur l'iPad)

Une web app : ouverte dans Safari, puis Partager › **Sur l'écran d'accueil**, elle a sa propre icône (logo A, goutte-plume) et s'ouvre en plein écran, sans barre Safari. Elle reprend le design et les écrans de la version Swift Playgrounds.

## Ce qui marche
- **Page de garde** au lancement (logo + « ENCRE »).
- **Bibliothèque** : « Ma bibliothèque », « toutes mes idées ! », carnets de profil sur l'étagère (étagère vide dessinée s'il n'y a rien), « ouverts récemment », recherche, tri, puces de dossiers et de tags.
- **Dossiers** et sous-dossiers : créer, renommer, couleur, déplacer, supprimer (le contenu remonte d'un niveau).
- **Barre du bas** : Bibliothèque, Récents, + rouge (nouveau carnet, nouveau dossier, sauvegarder, restaurer), Favoris, Fond de l'app (9 fonds, dont Nuit).
- **Nouveau carnet** : nom, couleur, motif (uni, reliure, rayures, pois, carreaux, bicolore, étiquette), police du titre, **photo de couverture**, contenu **agenda mensuel / hebdomadaire / journalier** à partir d'une date, papier (vierge, ligné, quadrillé, pointillé, Cornell, millimétré) et sa couleur, format (A4, A5, Letter, personnalisé, paysage).
- **Appui long sur un carnet** : ouvrir, favori, renommer, couverture, tags, déplacer, dupliquer, supprimer.
- **Éditeur** : vignettes des pages, stylo, stylo plume, stylo fin, surligneur, gomme (trait entier / pixel), couleurs favorites et palette, épaisseur, annuler / rétablir, écrire au doigt, barre de pages avec le + rouge (page simple, planners jour / semaine / mois, listes, habitudes, budget, cours, révisions, lectures), menu « … » (dupliquer, papier de la page, supprimer…).
- Enregistrement automatique sur l'iPad, hors ligne une fois installée.

## Pas encore (prochaines étapes, dans cet ordre)
Zoom, lasso, formes, texte et images, import / export PDF, templates enregistrés, recherche dans les pages.

## À savoir
- Safari et l'icône n'ont **pas** le même stockage : utilise toujours l'icône.
- Supprimer l'icône de l'écran d'accueil efface ses carnets : fais une sauvegarde (+ rouge › Sauvegarder la bibliothèque) avant.
- Une nouvelle version mise en ligne s'affiche au **lancement suivant** de l'app (parfois il faut la fermer et la rouvrir deux fois).

## Fichiers (tous à la racine du dépôt)
- `index.html`, `styles.css` : écrans et design « Étagère pop »
- `main.js` : démarrage
- `ui.js` : menus, fenêtres, icônes
- `db.js`, `store.js` : stockage local, carnets, dossiers, tags, sauvegarde
- `library.js`, `covers.js` : bibliothèque, tranches et couvertures
- `editor.js`, `ink.js`, `paper.js` : éditeur, traits, papiers et planners
- `sw.js`, `manifest.webmanifest`, `*.png` : installation et hors ligne
