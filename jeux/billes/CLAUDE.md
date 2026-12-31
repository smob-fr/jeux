# Mécabille : notes pour Claude Code

Casse-tête : deux billes (rouge et bleue) tombent sur une grille ; le joueur pose des pièces, puis lâche les
billes. Chacune doit finir dans le trou de sa couleur. `statut` : **production** depuis la 1.0.0 (31/12/2026). Nom choisi par Sébastien le
31/12 (avant : « Billes complices ») ; l'identifiant reste `billes` (dossier, adresse, `fr.smob.billes`, sauvegarde `billes.v1`).

## Règles du jeu

- La rouge (1) fait tout son trajet, puis la bleue (2) part.
- **Rampe** : elle envoie la bille en escalier, une case sur le côté et une case vers le bas. La case d'à côté doit être libre
  (bord, bloc, autre pièce, porte fermée ou bille : la bille reste sur la rampe). Les rampes s'enchaînent en diagonale.
- **Bloc** : la bille bute contre son côté ; tombée par le dessus, elle reste posée dessus. Dessin : une plaque d'acier vissée aux quatre coins (0.12.0).
- **Rien ne se traverse** (sauf boutons et inverseur), à l'écran non plus : `outils/traversees.cjs` le contrôle sur chaque niveau.
- **Bascule** : comme une rampe, mais elle pivote quand une bille la quitte.
- **Trappe** (porte violette) : fermée, elle occupe toute sa case et arrête la bille (dessus ou à côté). **Bouton** : l'ouvre
  pour toutes les billes suivantes : elle pâlit en fondu (une demi-seconde), il reste un pointillé et un cadenas ouvert, et on y
  entre par tous les côtés. Deux trappes
  voisines forment une porte de deux cases (dessinées soudées) ; `generer-niveaux.cjs portes` en soude à certains niveaux.
- **Porte de couleur** (`r`, `b`, `v`) : seule la bille de sa couleur la traverse ; les autres s'y arrêtent.
- **Tapis roulant** (`>`, `<`) : il pousse la bille case après case jusqu'au bout, puis elle tombe.
- **Tuyau** (`E1`/`S1`) : la bille entre par le haut et ressort par l'autre bout ; ailleurs, il l'arrête ; rien ne se pose dessus.
- **Tremplin** (pièce à poser) : la bille rebondit par-dessus la case d'à côté et redescend deux cases plus loin, sur la même ligne, puis tombe. Une pièce posée dans cette case la reçoit et la renvoie ; un bloc, une porte fermée ou une bille empêchent le saut. Les deux cases au-dessus (survolée et d'arrivée) doivent être libres : ni pièce, ni bloc, ni tapis. Elle saute à travers tout ce qu'elle traverse en tombant (bouton, levier, inverseur, porte ouverte ou de sa couleur, portillon) et le déclenche (0.14.1). Jamais sur la première ligne, ni juste sous la sortie d'un tuyau.
- **Mouvement sans fin** (deux tremplins ou deux tapis face à face) : la bille s'arrête au troisième tour (arrêt `boucle`).
- **Troisième bille** (verte, signe triangle) : elle part après la rouge et la bleue.
- **Rampe de verre** (pièce, `verre`) : une rampe qui se brise après le passage d'une bille ; la suivante tombe tout droit.
- **Mur de portes** (dès le 54, Sébastien 23-24/12, maquette `maquette_murs_de_portes`) : une rangée de blocs sur toute la
  largeur, percée de portes (une par bille) ; « ouvrir pour l'autre » (62) : la bille 1 passe sur le bouton violet, qui
  ouvre la porte violette du mur pour la bille 2 ; deux murs (86, 3 billes) : rouge-bleu-vert en haut, puis en bas
  rouge, violette (bouton sur le trajet de la 1) et orange (bouton sur le trajet de la 2). Dès le 54, **chaque porte est
  indispensable** : remplacée par un bloc, plus de solution (vérifié). La porte relais (0.8.0) est retirée : jugée inutile.
- **Boutons de couleur** : le bouton orange `P` n'ouvre que les portes orange `Q`, le violet `O` que les violettes `T`.
- **Inverseur** (`I`, disque jaune) : une bille qui passe dessus retourne tous les tapis roulants pour les suivantes.
- **Aiguillage** (`A`/`a`, dès le 101) : une bascule vissée au plateau ; elle pivote comme une bascule mais ne se déplace pas.
- **Porte à deux cadenas** (bouton `K` et trappe `T` dessinée avec deux cadenas, dès le 103) : chaque bille différente qui
  passe sur le bouton ouvre un cadenas ; la porte s'ouvre au deuxième (Sébastien, 24/12 : deux cadenas, pas de voyants).
- **Porte à un seul passage** (`U`, dès le 106) : elle laisse passer la première bille puis se referme derrière elle (devient
  un bloc). Le 106 l'apprend ; ensuite elle sert de « raccourci à ne pas gâcher » (108) : la bleue doit y passer, et la
  rouge y passerait sans pièce, donc il faut la détourner.
- **Portillon** (`W`/`M`, dès le 111) : dessiné en « rampe fantôme » (rampe en pointillé déjà penchée, avec charnière ; choix
  de Sébastien le 25/12) ; il laisse tomber la première bille tout droit, puis se rabat et devient une rampe pour les suivantes.
- **Levier** (`L`, dès le 201) : chaque bille qui passe dessus retourne toutes les **rampes rayées** (`J` droite, `j` gauche), pour
  les billes suivantes comme pour elle-même.
- **Canon** (`C` tire à droite, `c` à gauche, dès le 231) : la bille y tombe par le haut (ailleurs il l'arrête) et part tout droit
  jusqu'au premier obstacle : bord, bloc, mur du joueur, porte fermée, bille. Elle le touche, puis tombe juste devant. **Une rampe (ou une
  autre pièce) n'arrête pas un tir** : la bille s'y coince (arrêt `tir`).
- **Mur** (pièce, `mur`, dès le 234, briques) : plein comme un bloc, sans sens (un toucher le retire) ; il se pose face au canon. Sa fiche
  s'appelle `anticanon` (`mur` est celle du mur de portes).
- **Bloc coulissant** (`R`, sa rainure `=`, dès le 291) : heurté de côté, il glisse d'une case dans sa rainure et y reste ; par le dessus,
  il ne bouge pas.
- **Bille de plomb** (`plomb: "rouge"`, dès le 361) : elle seule casse les **blocs fissurés** (`F`), qui arrêtent les autres.
- **À toi l'ordre** (`choix: true`, `ordre` : l'ordre gagnant, dès le 261) : toucher une bille en haut échange son tour avec la suivante.
  L'ordre habituel ne gagne jamais (vérifié).
- **Répare la machine** (`poses`, `repare: 1` ou `2`, dès le 326) : tout est posé, 1 ou 2 pièces sont mal placées ou mal tournées ; on ne
  peut pas en changer plus. `solution` suit l'ordre de `poses`.
- **Tout est déjà posé** (niveau avec `poses`, stock vide) : 6 ou 7 pièces en place, qu'on ne peut que retourner (pointillé et ⇄) ;
  une seule orientation gagne.
- Une bille arrêtée reste en place et gêne la suivante.
- Poser : glisser la pièce (la case visée s'éclaire) ou toucher la réserve puis la case. Toucher une pièce posée : droite, puis gauche, puis retirée.

Avant tout développement : reformuler et montrer une maquette, puis attendre l'accord (voir `CLAUDE.md` racine).

## Le jeu (0.7)

- **100 niveaux** (`niveaux.js`) pour commencer (Sébastien, 16/12 : « que les 100 premiers ») ; le plan du générateur
  va jusqu'à 500 (changer `TOTAL` dans `outils/generer-niveaux.cjs`). 1 à 10 : une seule bille ; la deuxième arrive au 11 ; la verte (3e) au 72, puis de
  temps en temps. Chaque élément a sa fiche « Nouveau ! » au niveau où il apparaît (vérifié) : rampe vissée 6,
  bouton 8, bascule 14, porte de couleur 24, tapis 36, tuyau 48, tremplin 60, verte 72 ; nouveautés du 21/12 (maquette
  `maquette_variete_pieces`, validée sauf les « pièces en trop », qui rendaient les niveaux plus faciles) : portes de plusieurs
  couleurs 54 (devenu le mur de portes en 0.8.1), rampe de couleur 57 (retirée en 0.8.2), ouvrir pour l'autre 62 (porte relais en 0.8.0), tout est posé 66 (puis 79, 91, et après 100 les numéros en 12k + 7), rampe de
  verre 78, boutons de couleur 86 (deux murs à 3 billes en 0.8.1), inverseur 94. Ces 7 niveaux sont ceux de la maquette (`anciens-niveaux.cjs`). Ensuite, le
  générateur en remet souvent juste après leur arrivée (verre : une rampe sur 3 environ ; éléments : 0 à 2 par
  niveau, pas de boutons de couleur, d'inverseur ni de mur sur les grands plateaux). Dès le 54, plus de porte isolée : un mur
  de portes dans environ un niveau sur deux (`murer`, posé sur le trajet de la solution après la construction), toujours
  juste après l'arrivée d'une sorte de mur ; deux murs seulement à 3 billes.
- **Niveaux pièges** (Sébastien, 24/12 : « ça oblige à réfléchir au niveau avant de commencer à mettre des pièces ») :
  89 (fiche « Attention aux pièges »), 93 et 97, écrits à la main (maquette, `piege: true`) : 3 billes, deux murs, 8 portes
  et deux boutons dont un ne sert jamais (vérifié : aucune solution ne le touche, l'autre est nécessaire ; seules les
  portes du bon chemin doivent être indispensables). Après 100 : proposer d'abord de nouvelles idées en maquette, puis
  mélanger tous les éléments (pièges compris, à ajouter au générateur : `gen/murs.cjs` de la maquette).
- **Vraie difficulté** (Sébastien, 26/12 : les défis à solution unique étaient « plus simples que les autres » ; il a fini 101
  à 200 en une heure en réfléchissant sur 2 niveaux) : `recherche.cjs › chanceSansReflechir` joue comme quelqu'un qui règle
  les billes l'une après l'autre, au plus court, sans revenir en arrière. Un niveau qu'il gagne à coup sûr est simple, même
  avec une seule solution. **C'est cette mesure qui classe les niveaux, pas le nombre de pièces ou de solutions.**
- **101 à 200** (`outils/melanges.cjs`, 26/12) : un niveau difficile tous les 5 (chance ≤ 6 %, au moins deux nouvelles
  pièces) ; un sur deux (110, 120… 200) est un défi (trois mécanismes, solution unique, 3 billes, chance ≤ 2 %) ; juste après,
  un niveau pour souffler (25 à 75 %) ; les autres moyens (2 à 34 %) ; grands et maxi plateaux jamais gagnés d'avance.
  Les 11 défis de 21 à 100 suivent la même règle avec les éléments connus à leur niveau.
- **201 à 400** (`outils/suite.cjs`, 28/12 ; Sébastien : « mixes vraiment tout ce que tu as en stock », « ne fais pas des niveaux trop
  durs non plus, il faut que les gens puissent passer de niveau en niveau ») : un niveau dur tous les 10 (un sur deux est un défi :
  3 billes, solution unique, chance ≤ 5 %), toujours un simple juste après ; les autres simples (30 à 85 %) ou moyens (10 à 45 %) ;
  contre la montre en 3 (203, 213…), tout est posé 208, 228…, grands en 2 et 215, 235…, maxi 206, 226…, à toi l'ordre en 7 dès
  le 267, réparations en 4 dès le 334. Mécanismes tirés d'une pioche qui se vide avant de se remplir. Les six arrivées (201, 231, 261,
  291, 326, 361) et 210, 250, 270, 310, 344 sont ceux de la maquette validée (`outils/maquette-201-400.json`).
- **401 à 1000** (`outils/grand-melange.cjs`, 30/12 ; Sébastien : plus de nouvelles pièces, « mixer toutes les pièces qu'on a » ; style
  validé sur la maquette « mélanges de pièces ») : même rythme et mêmes difficultés que 201 à 400, avec un mécanisme de plus (2 ou 3
  dans un niveau simple, 3 dans un moyen ou un dur, 3 ou 4 dans un maxi, 1 ou 2 contre la montre, à 15 s). Combinaisons choisies pour
  que les paires de mécanismes reviennent aussi souvent (mur de portes + tuyau : rien trouvé). Jamais ensemble : deux façons d'ouvrir la porte violette, tapis et
  inverseur ; jamais deux tapis face à face. Toujours au moins 3 pièces à poser. Aucune fiche « Nouveau ! » : tout est déjà connu.
- **Difficulté** des autres niveaux à partir du 20 : classes mélangées au hasard (graine fixe) : facile (3 pièces, ≤ 6 solutions, ≤ 4 après
  le 150), moyen (3 pièces ≤ 2 solutions ou 4 pièces ≤ 4), difficile (4 pièces, solution unique), jamais deux
  difficiles de suite, toujours un facile après. Jamais moins de 3 pièces après le 19 (plancher qui ne redescend pas).
- **Défis** jusqu'au 100 (Sébastien, 17/12 puis 18/12 ; numéros gardés, niveaux refaits en 0.11.0, voir « Vraie difficulté ») : un tous les 8 niveaux dès le 20 (20, 28, 36…, décalé au
  suivant s'il tombe sur un niveau écrit à la main : 21, 28, 37, 44, 52, 61, 69, 76, 84, 92, 100), plus long à résoudre :
  5 pièces et 2 billes (au plus 2 solutions), ou dès le 84, 4 pièces et 3 billes (solution unique), aucune
  bille ne tombe seule. Bouton doré « ★ défi » dans la liste, petite annonce à l'ouverture. Recherche plus profonde
  (limite 2e6) : quelques minutes par défi. Un défi qui résiste : `DEBUT_ESSAI=1000 GEN_DOSSIER=/tmp/x node outils/generer-niveaux.cjs chercher 37 37`
  (autres essais, dans un autre dossier, en parallèle), puis copier le fichier trouvé dans `outils/gen/`.
- **Contre la montre** (Sébastien, 26/12, maquette « chrono direct ») : 16 niveaux, environ 1 sur 10 dès le 33 (table `CHRONO`
  de `generer-niveaux.cjs`), jamais à côté d'un défi. Champ `chrono` : le temps en secondes pour analyser et tout poser (8 s :
  pièces déjà posées, 2 ou 3 à retourner ; 10 à 12 s : 3 pièces ; 15 s : 4 pièces, une solution). Fiche de départ, plateau
  caché ; à zéro, si tout est posé les billes partent, sinon c'est raté. Chaque essai repart d'un plateau vide. Pas d'indice
  pendant le chrono ; après un échec, une vidéo donne 5 s de plus ; après 3 échecs, « Jouer sans chrono » (compte comme
  réussi). Appli en arrière-plan : essai annulé. Temps choisis d'après ses parties (14 s par niveau en médiane, sans se
  presser) : à ajuster avec `level_win` / `level_fail` (`chrono`, et `temps` si le temps est écoulé).
- **Plateaux** : 5×6 à 6×7 ; **grand** 7×9 (4 pièces : 5 rendait la recherche trop longue) au 30, 35, 40, 45 puis environ un sur 3 dès le 50 (`GRANDS`, puis numéros
  en 0, 3, 5, 8 après 100), **maxi** 8×11 tous les 20 dès le 70 (70, 90…), plus longs que durs. Grands plateaux :
  tremplin (ou bascule avant le 60), qui redevient une rampe si la recherche traîne (bascule après 120 essais, tout
  après 300). **3 billes** : 73, 74, 77, 80, 83, 87, 89, 94, 97 et les défis dès le 84 (`troisBilles`), jamais sur
  5 de large. **Pièces** : dès le 50, au moins 2 sortes (rampe + bascule ou tremplin), dès le 70 souvent les 3. Marqués « grand » / « maxi » dans la liste.
- Les 8 niveaux du prototype et les essais validés par Sébastien sont à leur place (`outils/anciens-niveaux.cjs`) :
  1, 2, 3, 11, 12, 14, 15, 17, puis 20 (exemple facile), 24, 36, 48, 60, 72 (2e essai de chaque élément), 64, 68
  (exemples moyen et difficile), 75 (grand plateau). Sauvegarde 0.6 : réussites 1 à 8 → 1, 2, 3, 11, 12, 14, 15, 17.
- Pas de vies, pas d'étoiles, pas de cadeau du jour (décision de Sébastien).
- **Indice** (💡) : pose une pièce de la solution enregistrée à sa place (liseré doré, elle ne bouge plus ; « Vider »
  la garde). Coûte un indice en réserve (`save.indices`), sinon une vidéo récompensée. Pas pendant le guidage.
- **Boutique** : « Sans pub » 3,99 € (`billes_noads`), lots de 5, 15 et 50 indices (0,99 / 1,99 / 4,99 €).
- **Pubs** : bannière sur l'accueil et la liste des niveaux seulement ; interstitielle en quittant l'écran de fin
  (`Kit.Ads.maybeInterstitial`, règle commune : une partie sur 2 dès le niveau 3, 2 min d'écart), une sur 3 montre un autre de nos jeux.
- **Niveaux fermés** : il faut réussir le précédent ; un niveau déjà réussi reste ouvert (testeurs). Tout est ouvert si `jeu.json › statut`
  vaut `prototype`. La liste s'ouvre à la page du niveau en cours, avec une pastille par centaine.
- **Jamais le nombre exact de niveaux** dans un texte (Sébastien, 31/12 : il y en aura peut-être 2000 à 4000) : « des centaines de niveaux ».
- **Note** (`Kit.Avis`) : niveaux 10, 20…, réussis pour la première fois, du premier coup et sans indice. **Rappel** : proposé après le niveau 5,
  un seul, 3 jours après la dernière partie.
- **Réglages** : fenêtre du kit (sons, musique, vibrations, statistiques, comment jouer, revoir le tutoriel, restaurer,
  effacer ma progression).
- **Musique** : `web/musique.mp3`, seul fichier audio du dépôt (« Clavier de bois », fait par Sébastien avec son abonnement Suno, passage 0:34 à 1:08).
  Boucle de 33,558 s calée sur les notes, avec 0,5 s de marge de chaque côté (`loopStart` 0,5, `loopEnd` 34,058) : garder ces valeurs avec le fichier.
  Volume 0,4 dans les menus, 0,2 en partie (son choix), coupée pendant les pubs et en arrière-plan. Elle remplace celle du kit
  (`Sound.startMusic` et `stopMusic` redéfinis). Dans un navigateur, elle attend le premier toucher.

## Fichiers et commandes

- `moteur.js` : simulation pure et recherche de toutes les solutions (navigateur et Node).
- `trajet.js` : le mouvement dessiné (`trajet()`) et le moment où chaque pièce change d'aspect (`changements()`, `aspect()`). Les
  formes (`plaque`, `pente`…) suivent les mesures du dessin : **une pièce redessinée ou ajoutée se change aussi ici**.
- `outils/traversees.cjs` : rejoue ce mouvement et signale toute bille qui entre dans une pièce pleine ; lancé par
  `verifier-niveaux.cjs` sur tous les niveaux (solution et 25 poses au hasard). **Une nouvelle pièce s'y ajoute**, avant ses niveaux. `rencontres()` met aussi chaque pièce d'après
  le 200 à côté de chaque autre, dans toutes les cases voisines (Sébastien, 28/12 : « vérifie bien les interactions ») : y ajouter
  toute nouvelle pièce (`NEUFS`, `AUTRES`). `suite.cjs` écarte tout niveau où quelque chose se traverse.
- `niveaux.js` : **généré** par `outils/generer-niveaux.cjs` (ne pas modifier à la main) :
  - `plan` affiche la recette de chaque niveau (classe, taille, billes, pièces, éléments) ;
  - `chercher [de] [a]` cherche les niveaux manquants dans `outils/gen/NNN.json` (ignoré par git ; on peut arrêter et
    relancer ; en lancer 4 en parallèle, chacun prend le prochain niveau libre) ; graine par numéro : reproductible ;
  - `assembler` écrit `niveaux.js`. Compter environ 1 h sur 4 cœurs pour 100 niveaux (les grands, maxi et difficiles sont lents).
  Pour changer un niveau : effacer son `gen/NNN.json` (ou changer sa recette), relancer `chercher`, puis `assembler`.
  Pour ajouter des niveaux sans refaire les anciens : `reprendre` remet d'abord ceux de `niveaux.js` dans `gen/`.
- `outils/suite.cjs` : plan et construction des niveaux 201 à 400. Il lâche les billes dans un plateau vide et décide de chaque case au
  moment où une bille y arrive (vide, mécanisme ou pièce) ; il écarte ensuite les niveaux où un élément ne sert pas. Mécanismes
  posés au hasard sur le plateau : presque rien n'est trouvé. Compter environ 10 minutes sur 4 cœurs pour 200 niveaux.
- `outils/grand-melange.cjs` : plan des niveaux 401 à 1000, construits par `suite.cjs › essai`. Un mélange introuvable après 120 000
  essais est remplacé par un autre (graine par numéro : reproductible). Compter environ 25 minutes sur 4 cœurs pour 600 niveaux.
- `outils/melanges.cjs` : plan et construction des niveaux 101 à 200 et des défis (combinaisons de mécanismes par numéro, contrôle
  que chacun sert) ; appelé par `generer-niveaux.cjs chercher`, qui met quelques secondes par niveau (quelques minutes
  pour un défi à trois mécanismes).
- `outils/recherche.cjs` : `chercher`, toutes les solutions en suivant la bille (environ 500 fois plus rapide que
  `resoudreVite`, contrôlé par `verifier-niveaux.cjs`), et `chanceSansReflechir`. **Une règle changée dans `moteur.js` se
  change aussi ici**, sauf pour les pièces d'après le 200 et le choix de l'ordre : `rejouer` y cherche en rejouant le moteur lui-même. Avec elle, les grands plateaux à 3 billes et des centaines de niveaux de plus sont possibles.
- `outils/generateur.cjs` : `construire` (pièces posées sur le trajet du moment, chacune sert) puis `affiner` (ajoute
  des blocs jusqu'à supprimer les solutions plus courtes ou trop nombreuses).
- `outils/concevoir-essais.cjs <element> [graine]` : cherche des niveaux pour présenter un nouvel élément.
- `moteur.js › resoudreVite` : toutes les solutions minimales, en ne posant qu'aux cases touchées par le trajet
  (bien plus rapide que `resoudre`, vérifié égal par `verifier-niveaux.cjs`).
- `index.html` : écrans (accueil, liste, boutique, plateau, fiches « Nouveau ! », résultat), tutoriel, indice, dessin
  canvas, sons.
- `outils/verifier-niveaux.cjs` : tous les niveaux (solution, aucune pièce inutile, bascule, tremplin et bouton
  nécessaires, plancher de 3 pièces, fiches), `--tout` compte aussi toutes les solutions (lent).
- **Identité** (Sébastien, 31/12) : trois billes sur leurs rampes au-dessus de leurs godets (`illustration()`), icône à la bille rouge qui tombe dans son
  godet (`icone()`), dessinées par `index.html`. `npm run images` en tire les icônes, l'écran de démarrage, les images de la fiche Google Play et la
  démo jouable `promo/demo.html` (`outils/demo-modele.html`) : **à relancer après tout changement de dessin**. Engrenages refusés sur l'accueil.
- `web/` : fichiers copiés tels quels dans `www/` (polices, icônes, musique, manifeste, confidentialité) par `outils/construire.mjs`.
- `tests/production.mjs` : nom, niveaux fermés, autopromotion, musique, note, rappel, démo jouable.
- `npm test` (construction, niveaux, bout en bout), `npm run serve`. Débogage : `window.__billes` (`ouvrir(i)`).
- Sauvegarde `billes.v1` (schéma 4) : uid, stats, sound/music/haptics/notif (kit), reussis { numéro }, vus, indices,
  noAds, bought. Statistiques : `level_*` (mode `aventure`), `hint_used`, `shop_open`.

## État et suite

- 1.1.1 (31/12) : vrais identifiants AdMob et clé RevenueCat Android (iOS : encore ceux de test).
- 1.1.0 (31/12) : musique (voir plus haut).
- **1.0.0 (31/12) : passage en production**, nouveau nom, accueil, icône. Niveaux et règles inchangés. Reste : test fermé
  et fiche Google Play (liste dans `docs/publication.md`), `autopromo.android` à `true` une fois en ligne. Niveaux après 1000 : plus tard.
- 0.15.1 (30/12) : on ne peut plus poser une pièce derrière un tuyau (Sébastien, niveau 692). La pose au doigt ne regardait que
  l'entrée et la sortie, pas les cases traversées (`tuyaux(niveau).corps`) ; le moteur et les outils les refusaient déjà. Les 95
  niveaux avec tuyau étaient concernés ; niveaux et solutions inchangés.
- 0.15.0 (30/12) : **1000 niveaux**. 401 à 1000 mélangent toutes les pièces, sans nouveauté (voir plus haut). Niveaux 1 à 400
  inchangés. `verifier-niveaux.cjs` contrôle les niveaux sur plusieurs cœurs. Suite prévue par Sébastien : aller vers 2000.
- 0.14.1 (30/12) : compatibilité des pièces, avant les niveaux 401 à 1000 (Sébastien : plus de nouvelles pièces, tout mélanger ; maquette
  « mélanges de pièces »). Le tremplin saute à travers boutons, levier, inverseur, portillon et porte de la couleur de la bille ; deux
  tremplins face à face ne rebondissent plus sans fin ; pas de saut juste sous un tuyau. Solutions enregistrées et trajets inchangés ;
  6 niveaux ont gagné des solutions (206, 219, 226, 286, 289 laissés ainsi ; 242 ajusté avec deux blocs). **Refusé par Sébastien, à ne
  pas reproposer** : une bille posée sur une porte ou un bloc reste en place quand il s'ouvre ou s'en va, et une rampe rayée se
  retourne même sous une bille arrêtée. À éviter dans les prochains niveaux : deux tapis face à face (dessinés comme un seul).
- 0.14.0 (30/12) : le **mur** (Sébastien, niveau 237 : une rampe qui arrête un tir, « d'une manière visuelle je trouve pas ça top » ;
  maquette « mur anti-canon », « seul le mur arrête le tir »). Niveaux 234, 296, 314 et 319 refaits avec un mur (`suite.cjs › AVEC_MUR`) :
  leur solution comptait sur une rampe. Les 30 autres niveaux à canon gardent leur solution. `sonde.mur` : la recherche essaie le mur
  dans les cases survolées par un tir.
- 0.13.0 (28/12) : **400 niveaux**. Quatre pièces (levier, canon, bloc coulissant, bille de plomb et blocs fissurés) et deux types de
  niveau (à toi l'ordre, répare la machine), maquette validée le 28/12. Trouvé en contrôlant toutes les rencontres et corrigé avant
  de créer les niveaux : saut de tremplin au travers d'un canon, tir de canon au travers d'un tapis, rampe à levier qui se retournait dans
  la bille, billes empilées dans un canon. Niveaux 1 à 200 inchangés. En réserve pour la suite : pot de peinture, ascenseur, bille
  endormie, portes jumelles (à montrer en maquette d'abord).
- 0.12.3 (28/12) : une porte à un seul passage ou un portillon ne se ferme qu'une fois la bille bien passée, même si elle repasse au
  travers en rebondissant sur un tremplin placé dessous (Sébastien, niveaux 105, 115, 116). Une bille que reçoit une rampe après un saut
  se pose dessus au lieu de s'y enfoncer, et une porte à cadenas a fini de pâlir quand la bille y entre. Règles, niveaux et
  solutions inchangés : seul le dessin change. Les boutons se traversent autant de fois qu'on veut (son choix, pas d'anneau).
- 0.12.2 (27/12) : le tremplin saute à travers une porte à un seul passage encore ouverte, qui se referme derrière la bille (Sébastien,
  niveau 137 : « la porte est ouverte ! »). Le 137 est ajusté : l'aiguillage, devenu inutile, est une rampe vissée ; sa solution gagne.
- 0.12.1 (27/12) : niveaux contre la montre, bille fantôme en bas et rampes impossibles à tourner (Sébastien, niveau 152). La barre
  du chrono rétrécissait le plateau sans qu'il soit remesuré ; `remesurer()` le fait à chaque image et à chaque toucher.
- 0.12.0 (27/12) : plateau redessiné, règles et niveaux inchangés. Les testeurs ne voyaient pas la limite du haut : cases crème
  à trait fin, barre épaisse en haut avec un trou cerclé de la couleur de chaque bille, tubes au-dessus. Rampe, bascule, verre,
  tremplin et portillon au milieu de leur case (la bille roule au-dessus). Bloc : plaque d'acier vissée aux quatre coins, à la
  place du bloc à creux jugé grossier. Maquette « limites du plateau », choix de Sébastien. Le fond est clair : pas de repère blanc.
- 0.10.0 (26/12) : niveaux contre la montre (33, 42, 56, 67, 74, 87, 96, 102, 113, 122, 138, 152, 162, 177, 183, 192).
- 0.9.1 (26/12) : une rampe (ou une autre pièce) dans la case où retombe la bille n'empêche plus le tremplin de sauter
  (Sébastien, niveau 176) : elle reçoit la bille. Niveaux inchangés, 13 ont des solutions en plus (63, 81, 111, 135,
  137, 142, 146, 155, 157, 161, 169, 176, 185), laissés ainsi (son choix).

- 0.11.0 (26/12) : niveaux 101 à 200 refaits (sauf ceux écrits à la main et six « tout est posé ») et les 11 défis d'avant le
  100, plus durs et plus mélangés (maquette « niveaux durs »). Les nouveautés arrivent plus tôt : aiguillage 101, deux
  cadenas 103, un seul passage 106 (raccourci 108), portillon 111 ; piège au 129. Suite prévue : une nouvelle pièce ou un
  nouveau type de niveau tous les 50 niveaux environ, à montrer en maquette d'abord.
- 0.9.0 (25/12) : **200 niveaux**. Quatre nouveautés après le 100 (maquette « après le niveau 100 », validée le 25/12) :
  aiguillage 101, porte à deux cadenas 121, porte à un seul passage 137 (puis raccourci 141), portillon 157, chacun écrit
  à la main au niveau de sa fiche, plus un niveau piège au 129. Générateur après 100 : 2 ou 3 éléments mélangés par niveau
  (au plus un mur ou une nouveauté, la dernière arrivée plus souvent), jamais la même combinaison trois fois de suite,
  niveaux en chaîne environ 1 sur 3 (toujours avec aiguillage, deux cadenas, portillon ; à 3 billes, un des deux maillons
  suffit). Chaque nouveauté est vérifiée : aiguillage remplacé par une rampe vissée, bouton à deux coups retiré, porte à un
  seul passage murée, portillon vide ou déjà rabattu : plus de solution. Limites trouvées en cherchant (recherche trop
  longue sinon) : grands plateaux à 2 billes seulement, deux cadenas seulement à 2 billes (le 121 fait main en a 3), maxi
  plateaux sans élément fixe après 60 essais. Rampe de couleur toujours absente.

- 0.8.2 (24/12) : rampe de couleur retirée de tout le jeu (Sébastien : une pièce que les billes traversent n'est pas
  assez claire ; règle : rien ne se laisse traverser) ; niveaux 57, 74, 77 et 96 refaits sans elle.
- **Principe du jeu** (Sébastien, 24/12) : une machine de Rube Goldberg dont l'action finale est l'atterrissage des billes.
  Niveaux « en chaîne » (sans les billes d'avant, la suivante n'arrive pas) : un tiers environ des 100 premiers ;
  après 100, certains niveaux sont construits exprès pour ça, un peu plus souvent (pas une règle pour tous).
- 0.8.1 (24/12) : porte relais retirée ; murs de portes (54), « ouvrir pour l'autre » (62), deux murs à 3 billes (86) ;
  chaque porte indispensable dès le 54 (grands plateaux 55, 58, 73 et niveau 75 : la porte inutile devient un bloc) ;
  niveaux 56, 59, 67, 71, 74, 77, 81, 82, 87 et 99 regénérés avec un mur ; niveaux pièges 89, 93 et 97.
- 0.8.0 (21/12) : nouvelles pièces après le 50 (rampe de couleur, rampe de verre, porte relais, boutons de couleur,
  inverseur, « tout est posé »), niveaux 50 à 100 regénérés sauf les défis ; les grands plateaux 70, 73, 88, 90, 95 et 98
  (et le 97 si sa recherche n'aboutit pas) reprennent ceux de la 0.7, trop longs à chercher de nouveau. Niveau 86 : un autre
  que celui de la maquette (l'orange n'y servait pas).
- 0.7.0 : jeu complet en prototype (100 niveaux, accueil, liste, réglages, pubs, indice, boutique), à essayer sur téléphone.

