# Billes complices : notes pour Claude Code (prototype)

Casse-tête : deux billes (rouge et bleue) tombent sur une grille ; le joueur pose des pièces, puis lâche les
billes. Chacune doit finir dans le trou de sa couleur. `statut` : **prototype** (ne touche jamais au code
commun, voir le `CLAUDE.md` racine). Nom provisoire.

## Règles du jeu

- La rouge (1) fait tout son trajet, puis la bleue (2) part.
- **Rampe** : elle envoie la bille en escalier, une case sur le côté et une case vers le bas. La case d'à côté doit être libre
  (bord, bloc, autre pièce, porte fermée ou bille : la bille reste sur la rampe). Les rampes s'enchaînent en diagonale.
- **Bloc** : la bille bute contre son côté ; tombée par le dessus, elle reste dans son creux.
- **Rien ne se traverse**.
- **Bascule** : comme une rampe, mais elle pivote quand une bille la quitte.
- **Trappe** : fermée, elle arrête la bille (dessus ou à côté). **Bouton** : l'ouvre.
- Une bille arrêtée reste en place et gêne la suivante.
- Poser : glisser la pièce (la case visée s'éclaire) ou toucher la réserve puis la case. Toucher une pièce posée : droite, puis gauche, puis retirée.

Avant tout développement : reformuler et montrer une maquette, puis attendre l'accord (voir `CLAUDE.md` racine).

## Fichiers et commandes

- `moteur.js` : simulation pure et recherche de toutes les solutions (navigateur et Node).
- `niveaux.js` : les 8 niveaux, écrits à la main à partir d'une recherche automatique.
- `index.html` : écrans (accueil, plateau, fiches « Nouveau ! », résultat), tutoriel, dessin canvas, sons.
  `trajet()` transforme les étapes du moteur en un mouvement continu (la bille roule, elle ne remonte jamais).
- `outils/verifier-niveaux.cjs` : solvabilité, aucune pièce inutile, bascule et bouton nécessaires.
- `npm test` (construction, niveaux, bout en bout), `npm run serve`. Débogage : `window.__billes`.
- « Recommencer à zéro » (accueil, avec confirmation) efface `reussis` et `vus` : les tutos reviennent.
- Sauvegarde `billes.v1` : uid, stats, son, reussis { numéro }, vus. Statistiques : `level_*`, mode `aventure`.

## État et suite

- Fait : 8 niveaux (1 à 3 avec une seule bille ; la deuxième arrive au niveau 4 ; une troisième, bien plus tard), une fiche animée par élément (`FICHES`), guidage à la main aux niveaux 1 et 2, sons, sauvegarde et statistiques du kit.
- Volontairement absent : carte, étoiles, vies, pubs, achats, générateur de niveaux.
- À décider après essai sur téléphone : le jeu est-il amusant ? Si oui, générateur et 100 à 200 niveaux.
