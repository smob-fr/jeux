# Billes complices : notes pour Claude Code (prototype)

Casse-tête : deux billes (rouge et bleue) tombent sur une grille ; le joueur pose des pièces, puis lâche les
billes. Chacune doit finir dans le trou de sa couleur. `statut` : **prototype** (ne touche jamais au code
commun, voir le `CLAUDE.md` racine). Nom provisoire.

## Règles du jeu

- Les billes descendent d'une ligne par temps ; la rouge bouge toujours en premier.
- **Rampe** : la bille descend en diagonale (droite ou gauche). Contre un bord, elle tombe tout droit.
- **Bascule** : comme une rampe, mais elle pivote quand une bille la quitte.
- **Bloc** : la bille reste coincée. **Trappe** : la bille attend dessus. **Bouton** : ouvre la trappe.
- Deux billes n'occupent jamais la même case : la seconde attend.
- Toucher une pièce posée : droite, puis gauche, puis retirée. On peut aussi la faire glisser.

Des rampes fixes seules ne peuvent pas être partagées : deux billes passant par la même rampe suivent ensuite
le même chemin. Le partage passe par la bascule (ou l'attente).

## Fichiers et commandes

- `moteur.js` : simulation pure et recherche de toutes les solutions (navigateur et Node).
- `niveaux.js` : les 5 niveaux, écrits à la main à partir d'une recherche automatique.
- `index.html` : écrans (accueil, plateau, fiches « Nouveau ! », résultat), tutoriel, dessin canvas, sons.
- `outils/verifier-niveaux.cjs` : solvabilité, aucune pièce inutile, bascule et bouton nécessaires.
- `npm test` (construction, niveaux, bout en bout), `npm run serve`. Débogage : `window.__billes`.
- Sauvegarde `billes.v1` : uid, stats, son, reussis { numéro }, vus. Statistiques : `level_*`, mode `aventure`.

## État et suite

- Fait : 5 niveaux, tutoriel du niveau 1, sons, sauvegarde et statistiques du kit.
- Volontairement absent : carte, étoiles, vies, pubs, achats, générateur de niveaux.
- À décider après essai sur téléphone : le jeu est-il amusant ? Si oui, générateur et 100 à 200 niveaux.
