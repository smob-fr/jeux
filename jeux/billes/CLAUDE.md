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
- **Porte de couleur** (`r`, `b`, `v`) : seule la bille de sa couleur la traverse ; les autres s'y arrêtent.
- **Tapis roulant** (`>`, `<`) : il pousse la bille case après case jusqu'au bout, puis elle tombe.
- **Tuyau** (`E1`/`S1`) : la bille entre par le haut et ressort par l'autre bout ; ailleurs, il l'arrête ; rien ne se pose dessus.
- **Tremplin** (pièce à poser) : la bille rebondit par-dessus la case d'à côté et redescend deux cases plus loin, sur la même ligne (case libre, comme pour une rampe), puis tombe. Les deux cases au-dessus (survolée et d'arrivée) doivent être libres : jamais sur la première ligne.
- **Troisième bille** (verte, signe triangle) : elle part après la rouge et la bleue.
- Une bille arrêtée reste en place et gêne la suivante.
- Poser : glisser la pièce (la case visée s'éclaire) ou toucher la réserve puis la case. Toucher une pièce posée : droite, puis gauche, puis retirée.

Avant tout développement : reformuler et montrer une maquette, puis attendre l'accord (voir `CLAUDE.md` racine).

## Fichiers et commandes

- `moteur.js` : simulation pure et recherche de toutes les solutions (navigateur et Node).
- `niveaux.js` : les 8 niveaux, écrits à la main à partir d'une recherche automatique.
- `essais.js` : 10 niveaux d'essai (2 par nouvel élément), sur l'accueil, réussites dans `save.essais`.
  Trouvés par `outils/concevoir-essais.cjs <element> [graine]`, qui s'appuie sur `outils/generateur.cjs`.
  Les 4 exemples (facile, moyen, difficile, grand plateau) viennent de `generateur.cjs › construire` (pièces posées
  sur le trajet) puis `affiner` (ajoute des blocs jusqu'à supprimer les solutions plus courtes ou trop nombreuses).
  Lent au-delà de 4 pièces : à accélérer avant les 500 niveaux.
- `moteur.js › resoudreVite` : toutes les solutions minimales, en ne posant qu'aux cases touchées par le trajet
  (bien plus rapide que `resoudre`, vérifié égal par `verifier-niveaux.cjs`).
- `index.html` : écrans (accueil, plateau, fiches « Nouveau ! », résultat), tutoriel, dessin canvas, sons.
  `trajet()` transforme les étapes du moteur en un mouvement continu (la bille roule, elle ne remonte jamais).
- `outils/verifier-niveaux.cjs` : solvabilité, aucune pièce inutile, bascule et bouton nécessaires.
- `npm test` (construction, niveaux, bout en bout), `npm run serve`. Débogage : `window.__billes`.
- « Recommencer à zéro » (accueil, avec confirmation) efface `reussis` et `vus` : les tutos reviennent.
- Sauvegarde `billes.v1` : uid, stats, son, reussis { numéro }, vus. Statistiques : `level_*`, mode `aventure`.

## État et suite

- 0.6.0 : nouveaux éléments jouables dans « Essais », à faire valider par Sébastien sur téléphone avant de
  générer les 500 niveaux (décisions : voir la mémoire du projet et le fil de discussion).

- Fait : 8 niveaux (1 à 3 avec une seule bille ; la deuxième arrive au niveau 4 ; une troisième, bien plus tard), une fiche animée par élément (`FICHES`), guidage à la main aux niveaux 1 et 2, sons, sauvegarde et statistiques du kit.
- Volontairement absent : carte, étoiles, vies, pubs, achats, générateur de niveaux.
- À décider après essai sur téléphone : le jeu est-il amusant ? Si oui, générateur et 100 à 200 niveaux.
