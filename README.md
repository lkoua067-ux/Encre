# Encre — version web (installable sur l'iPad)

Une web app : ouverte dans Safari, puis Partager › **Sur l'écran d'accueil**, elle a sa propre icône (logo A, goutte-plume) et s'ouvre en plein écran, sans barre Safari. Elle reprend le design et les écrans de la version Swift Playgrounds.

## Ce qui marche
- **Page de garde** au lancement (logo + « ENCRE »).
- **Bibliothèque** : « Ma bibliothèque », « toutes mes idées ! », carnets de profil sur l'étagère (étagère vide dessinée s'il n'y a rien), « ouverts récemment », recherche, tri, puces de dossiers et de tags.
- **Dossiers** et sous-dossiers : créer, renommer, couleur, déplacer, supprimer (le contenu remonte d'un niveau).
- **Barre du bas** : Bibliothèque, Récents, + rouge (nouveau carnet, nouveau dossier, sauvegarder, restaurer), Favoris, Fond de l'app (9 fonds, dont Nuit).
- **Nouveau carnet** : nom, couleur, motif (uni, reliure, rayures, pois, carreaux, bicolore, étiquette), police du titre, **photo de couverture**, contenu **agenda mensuel / hebdomadaire / journalier** à partir d'une date, papier (vierge, ligné, quadrillé, pointillé, Cornell, millimétré) et sa couleur, format (A4, A5, Letter, personnalisé, paysage).
- **Appui long sur un carnet** : ouvrir, favori, renommer, couverture, tags, déplacer, dupliquer, supprimer.
- **Éditeur** : vignettes des pages, stylo, stylo plume, stylo fin, surligneur, gomme (trait entier / pixel), couleurs favorites et palette, épaisseur, annuler / rétablir, écrire au doigt, barre de pages avec le + rouge (page simple, planners jour / semaine / mois, listes, habitudes, budget, cours, révisions, lectures), menu « … » (dupliquer, papier de la page, ajuster à la largeur, exporter en PDF, supprimer…).
- **Zoom à deux doigts** (jusqu'à 5×) et défilement au doigt, avec élan. Sur Mac : pincer sur le trackpad.
- **Lasso** (entourer des traits) et **Déplacer et redimensionner** (encadrer) : glisser la sélection, poignée rouge pour agrandir, dupliquer, supprimer.
- **Formes** : trait, flèche, rectangle, ellipse.
- **Texte et images (Aa)** : toucher la page crée un texte avec un cadre rouge ; la poignée rouge l'agrandit ; écrire au Pencil dedans le transforme en texte tapé (Griffonner) ; police, taille, gras, couleur ; insérer une photo ou une image.
- **Mes polices** : Aa › « Ajouter / gérer mes polices… » (fichiers .ttf ou .otf enregistrés dans Fichiers).
- **PDF** : + rouge de la bibliothèque › « Importer un PDF » (un carnet, une page par page du PDF, on écrit dessus) ; + rouge de l'éditeur › Importer (ajouter un PDF ou une image comme fond de page) ; « Exporter en PDF » (appui long sur un carnet, ou menu « … »).
- Enregistrement automatique sur l'iPad, hors ligne une fois installée (l'import d'un PDF demande internet, pour charger le lecteur de PDF).

## Pas encore
Modèles de page personnels (« Enregistrer comme modèle »), recherche dans le contenu des pages.

## À savoir
- Pour que le Pencil se transforme en texte : Réglages › Apple Pencil › **Griffonner** activé.
- Safari et l'icône n'ont **pas** le même stockage : utilise toujours l'icône.
- Supprimer l'icône de l'écran d'accueil efface ses carnets : fais une sauvegarde (+ rouge › Sauvegarder la bibliothèque) avant.
- Une nouvelle version mise en ligne s'affiche au **lancement suivant** de l'app (parfois il faut la fermer et la rouvrir deux fois).

## Fichiers (tous à la racine du dépôt)
- `index.html`, `styles.css` : écrans et design « Étagère pop »
- `main.js` : démarrage
- `ui.js` : menus, fenêtres, icônes
- `db.js`, `store.js` : stockage local, carnets, dossiers, tags, sauvegarde
- `library.js`, `covers.js` : bibliothèque, tranches et couvertures
- `editor.js`, `edstate.js` : éditeur (barres, pages, menus, annuler)
- `canvas.js` : zoom, défilement, écriture, gomme, lasso, formes
- `elements.js`, `fonts.js` : textes, images, polices
- `assets.js`, `pdfio.js` : fichiers des pages, import / export PDF
- `ink.js`, `paper.js` : traits, papiers et planners
- `sw.js`, `manifest.webmanifest`, `*.png` : installation et hors ligne
