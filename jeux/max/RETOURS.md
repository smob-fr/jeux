# Retours des testeurs — à traiter

Liste des retours reçus et ce qui a été fait.

**État : les trois retours ci-dessous sont traités** (amulettes, flèches en bois / empoisonnées, stalactites variées). Les vrais achats et les vraies vidéos ne fonctionneront que dans l'appli des stores ; sur le web, ce sont des écrans de démonstration.

## 1. « Passer un niveau » n'est ni amusant ni rentable

**Retour** : plutôt qu'un saut de niveau, donner une vie supplémentaire ou un bonus d'invincibilité
pour un ou deux obstacles. Ou un pack bonus à 0,99 €, ou une pub.

**Piste proposée** :
- **Amulette de jade** : absorbe 2 coups dans le niveau (pas les chutes dans le vide), avec une
  seconde d'invincibilité après chaque coup.
- **« Repartir d'ici ? »** juste après une mort (4 s pour accepter) : on reprend à l'endroit de la mort,
  avec une amulette active.
- Les amulettes s'obtiennent avec les **pièces d'or** (≈ 30 pièces = 1 amulette), une **vidéo
  sponsorisée** (= 1 amulette) ou un **pack à 0,99 €** (= 10 amulettes). En option : pack 2,99 €
  (40 amulettes + chapeau doré). Achats et vidéos réels uniquement dans l'appli des stores ;
  écrans de démonstration sur le web.
- « Passer le niveau » relégué en dernier recours (après une dizaine d'échecs), discret.
- Garde-fou : le jeu reste faisable sans payer (l'aide automatique reste).

À valider : prix, nombre de pièces par amulette, place de « passer le niveau ».

## 2. Pouvoir neutraliser les flèches

**Retour** : considérer les flèches comme des ennemis standard, qu'on puisse frapper ou sur lesquels
on puisse sauter.

**Piste proposée** : deux sortes de flèches bien distinctes à l'œil.
- **Flèches en bois** (pointe grise, plumes vertes) : cassées d'un coup de massue (parade), on peut
  rebondir dessus en sautant.
- **Flèches empoisonnées** (pointe rouge, traînée violette) : mortelles, incassables.
- Répartition : niveau 8 et actes 1 à 3 en bois uniquement (le niveau 14 devient plus facile) ;
  actes 4-5 mélangés ; défis et actes 6 à 10 surtout empoisonnées, avec quelques flèches en bois
  placées pour rebondir vers un passage.
- Idée en plus : flèche en bois plantée dans un mur qui sert de marche.

## 3. Les pics du plafond qui tombent sont trop prévisibles

**Retour** : le piège revient trop souvent sans variante ; on le devine avant d'y être.

**Constat** (comptage dans `levels.js`) : les stalactites qui tombent apparaissent dans **21 niveaux**,
presque toujours de la même façon (couloir bas, une stalactite toutes les 3 cases, chute 2 cases
avant le passage). Elles font partie de la rotation automatique des sections « Défi », d'où la
répétition.

**Piste proposée** :
- Les réduire à une dizaine de niveaux et les retirer de la rotation automatique des défis.
- Les cacher parmi des **stalactites de décor inoffensives** (grises) dans des salles hautes, avec
  un indice discret sur les vraies (pointe rouge, poussière qui tombe).
- Varier le comportement, une variante différente à chaque apparition :
  - **fausse alerte** : elle tremble mais ne tombe pas… c'est la suivante qui tombe ;
  - **en cascade** : elles tombent l'une après l'autre en partant de derrière Max, il faut courir ;
  - **au saut** : elle ne tombe que si Max saute dessous ;
  - **au retour** : rien à l'aller, elle tombe quand on revient sur ses pas (niveaux où la porte s'enfuit) ;
  - **utile** : une fois tombée, elle forme une marche pour atteindre une corniche ;
  - **mémoire** : après une mort, le moment de la chute change.
- Plus largement : faire la même revue pour les autres pièges répétés (pics qui sortent du sol,
  sol qui s'effondre) et donner à chaque piège plusieurs variantes, jamais deux fois la même
  d'affilée.

---

# Retours de décembre 2026

## Les « amulettes » deviennent des « émeraudes »

**Retour** : retirer le terme « Amulettes » du jeu, le remplacer par « Émeraudes ».

**Fait** : tous les textes visibles disent « émeraude » (bouton en jeu, « Repartir d'ici ? », boutique,
vidéo, achats de `jeu.json`, fiche des stores, politique de confidentialité). Les noms internes
(sauvegarde `progress.amulettes`, identifiants des produits) ne changent pas : les joueurs gardent
leurs émeraudes et les produits n'ont pas à être recréés.

## Moins de magie et de surnaturel

**Retour** : l'Œil de Jade est une clé, pas un objet magique ; dire le moins possible sur le reste.

**Fait** :
- Récit d'ouverture : l'Œil de Jade est une clé qui ouvre la porte d'un fabuleux trésor ; on le
  croyait une légende jusqu'à ce qu'on retrouve sa trace. Plus de « créature qui garde ». À la fin,
  Max et Archibald glissent l'Œil dans la serrure et la porte du trésor s'ouvre.
- « L'Œil de Jade réunit ceux qui le cherchent » devient la légende retrouvée par le grand-père.
- Monde 4 : plus de palais céleste ni de gardien de marbre qui parle (niveau 5 renommé « Les
  terrasses de marbre ») ; l'Oiseau-tonnerre devient « le grand oiseau » ; les fragments ne brillent
  plus pour montrer le volcan (une vieille carte le montre).
- Monde 2 : plus de moines ni de monastère, mais les habitants du village ; « Les drapeaux de
  prière » deviennent « Les drapeaux du col » ; le mur de glace qui montrait Archibald enfant
  devient une vieille photo.
- Momies gardées, sans Ramsès. Rayon du dieu Soleil : on parle seulement d'éclairs. Plus de
  « le temple se venge ». Archibald ne dit plus « L'Œil de Jade me remercie ».

## Le premier niveau est plus dur que les suivants

**Retour** : beaucoup trouvent le 1-1 plus compliqué que les niveaux d'après, en particulier « le saut
au-dessus des 6 pics d'affilée ».

**Constat** : les « 6 pics » sont une fosse de 3 cases garnie de pics (2 pointes par case), posée par
le générateur dans le dernier tiers du niveau, où la difficulté monte. Juste derrière, deux sols
s'effondraient. Le 1-1 faisait 204 cases, autant que les autres.

**Fait** : le 1-1 garde le même ordre (il enseigne les bases : pics, dynamite, serpent, liane, salle
secrète) mais devient une vraie découverte : 160 cases, pas de passage difficile (fosses de 2 cases,
pics seuls), 2 pièges surprises seulement, plus de sols qui s'effondrent. Les autres niveaux ne
changent pas.

**Retour (21/12)** : « encore assez rude pour un premier niveau ». La seconde moitié restait fabriquée
par le générateur : piliers étroits au-dessus du vide, sauts de marche en marche, sol qui se dérobe.

**Fait** : plus de partie générée dans le 1-1. Après la seconde liane (7 cases de vide, comme la
première), sol plein jusqu'à la porte : une marche, un serpent, des pics. Plus aucun double pic :
chaque pic tient sur une seule case. Une seule surprise (un pic seul qui se décale). 98 cases.

## « Repartir d'ici » avec une vidéo renvoyait au début

**Retour** : « après la vidéo, je revenais toujours au début, pas à l'endroit où je suis morte ».

**Constat** : l'endroit de reprise n'était mémorisé que quand Max se tenait sur 3 cases de pierre.
Sur les nuages (monde 4), la neige ou la glace (monde 2), ou en nageant (monde 3), il restait au
départ ou au drapeau : la vidéo y renvoyait.

**Fait** : l'endroit de reprise est aussi mémorisé sur la neige, la glace, les grilles et les vrais
nuages, et sous l'eau dans les colonnes de bulles. Si le sol a disparu depuis (sol qui s'ouvre,
nuage qui fond), Max est reposé sur le sol stable le plus proche derrière. Il repart avec l'air et la
chaleur au maximum. Nouveau test automatique : mort au-delà du milieu du 1-1, du 2-1 et du 4-1,
vidéo, Max repart au bon endroit.

## Écran noir après la pub entre deux niveaux

**Retour** : après la pub entre deux niveaux, l'écran du jeu est tout noir ; il ne reste que les
boutons d'action.

**Constat** : dans le navigateur, tout s'affiche bien après la pub simulée. Dans l'appli Android, la
vraie pub plein écran fait passer le jeu en arrière-plan, et le navigateur peut alors vider les
images que le jeu garde en mémoire : les morceaux du décor (dessinés une fois, puis recopiés), le
motif de briques du fond. Leur clé n'ayant pas changé, le jeu ne les redessinait jamais : il ne
restait que le fond sombre, et les boutons (qui ne sont pas dans le canevas).

**Fait** : au retour (page de nouveau visible, fenêtre active, fin d'une pub ou d'une vidéo, contexte
du canevas rendu par le navigateur), le jeu jette toutes ses images en cache et recrée le canevas. Un
morceau de décor dont le contexte a été perdu est aussi redessiné. Nouveau test automatique : on
vide les images en cache comme le fait Android, et le décor doit revenir.

## 1-11 : les trois pics du début, et la « latence » du retour arrière

**Retour** : au 1-11, les commandes de retour arrière et de saut semblent avoir un temps de latence,
et les pics tombent sur la tête.

**Constat** : pas de retard ajouté au saut. Mais après une première chute, les trois pics ne se
décrochaient que quand Max était dessous et le touchaient en 0,23 s : ni reculer ni sauter ne marchait.
Et avec un doigt encore posé sur ▶, appuyer sur ◀ arrêtait Max sans le faire reculer.

**Fait** : les trois pics tombent à chaque essai comme au premier (ils tremblent avant que Max soit
dessous). Avec les deux flèches tenues, la dernière touchée gagne, dans tous les niveaux. Deux
nouveaux tests automatiques.
