# Idées

Pistes communes à tous les jeux, puis idées propres à chacun. Les feuilles de route détaillées
restent dans le dossier de chaque jeu.

## Pour tous les jeux

- **Promotion croisée** : l'autopromotion entre les interstitielles est faite, avec vidéo et démo jouable (`kit/promo.js`). Reste
  possible : une carte « Nos autres jeux » dans les réglages ou l'accueil.
- **Musique** enregistrée par un musicien, pour remplacer la musique synthétisée.
- **Calendrier d'événements** : rallye du week-end, défi de la semaine, avec le même système de
  rappels.
- **Sauvegarde dans le nuage** (compte Google Play Jeux ou iCloud) pour changer de téléphone sans
  perdre sa progression.

## Mélo Pop

- Plus de types d'obstacles : cadenas, cases vides (les notes gelées sont faites, version 2.2).
- Musique et sons enregistrés, pour remplacer les sons synthétisés.

## Ça Roule

Voir `jeux/ca-roule/docs/ROADMAP.md`.

## Max et l'Œil de Jade

Mondes futurs envisagés dans `jeux/max/CADRAGE.md` : pyramides, île aux pirates, forêt de la nuit, train
fou, banquise, laboratoire d'Archibald.

## Pingo Glisse (prototype)

Pistes pour en faire un jeu complet (monétisation, missions, cosmétiques, nouveaux mondes) : `jeux/pingo/CLAUDE.md`.

- **Mode course** (idée du propriétaire, 08/12, à faire une fois les premiers niveaux validés) : plusieurs
  pingouins partent en même temps sur les mêmes collines, il faut arriver le premier à l'igloo. Les
  adversaires peuvent être des robots du moteur (`outils/robots.cjs` : débutant, bon, joueur, expert,
  parfait) rejoués comme Plume, le moniteur de glisse, avec des niveaux de difficulté ; plus tard, ses propres
  meilleurs parcours ou ceux d'amis (enregistrés en appuis, très légers).
  Peur du propriétaire : ne plus voir son pingouin parmi 4 ou 5. Deux vues essayées (0.11.0) ; gardée :
  **vue de côté**, une ligne de collines par concurrent en arrière-plan (terrain d'essai, 0.12.0).

## Nouveaux jeux (décembre 2026)

Cinq pistes choisies loin des genres copiés à l'infini (tri de boules, parkings bloqués, empilage,
coureurs sans fin), faisables avec notre stack (dessins en code, sons synthétisés, générateur de
niveaux qui vérifie la faisabilité) et branchées sur le kit (vidéos récompensées pour les aides,
interstitielles entre les niveaux, « Sans pub »). Avant de lancer l'une d'elles, vérifier sur le
Play Store qu'aucun jeu proche n'occupe déjà la place, puis écrire un cadrage (règles, progression,
monétisation) avant de coder, comme pour Max.

Thèmes : respecter la règle du `CLAUDE.md` de la racine (« Thèmes des jeux ») : pas de violence ni de
mort, pas de magie, pas de dieux, pas de mythologie. Les cinq pistes ci-dessous la respectent.

### Le Perchoir (le plus rapide à faire)

Énigme de logique : placer des oiseaux sur une branche en respectant leurs envies (« le merle ne veut
pas être à côté du chat », « les deux moineaux restent ensemble », « le hibou veut le bout de la
branche »). Énigme du jour et centaines de niveaux.

- Accroche : principe des énigmes de logique, mais mignon et compris en 5 secondes ; le rendez-vous
  quotidien fidélise.
- Revenus : indices (vidéo ou boutique), « Sans pub », rappel du défi du jour.
- Peu copié : ces énigmes existent sur papier, rarement en version jolie et grand public.
- Réalisation : facile ; le générateur garantit une solution unique.

### Rouages (le plus original, cohérent avec Mélo Pop)

Une boîte à musique en panne : placer des engrenages de tailles différentes pour relier la manivelle
au cylindre (deux roues qui se touchent tournent en sens inverse). Quand tout tourne dans le bon sens,
une mélodie se joue, différente à chaque niveau, et rejoint un « juke-box ».

- Accroche : casse-tête plus récompense musicale, envie d'entendre la mélodie suivante.
- Revenus : aides, packs de mélodies (classique, comptines, Noël), « Sans pub ».
- Peu copié : jeux d'engrenages rares, angle musical unique. Réutilise le moteur de sons de Mélo Pop,
  promotion croisée naturelle.
- Réalisation : moyenne.

### Pliage

Une feuille quadrillée, colorée au recto et au verso : la plier le long des traits (glissement de
doigt) pour que le dessin visible corresponde au modèle.

- Accroche : chaque pli est un petit « ah ! », niveaux de 1 à 2 minutes.
- Revenus : aide « montre-moi le prochain pli » en vidéo, lots d'aides, interstitielles.
- Peu copié : le pliage est rare en jeu mobile. Le générateur part de la solution et déplie : des
  centaines de niveaux sûrs.
- Réalisation : moyenne, tout en 2D.

### Ombres

Une lampe, un mur, quelques formes découpées : les déplacer et les tourner devant la lampe pour que
l'ombre dessine la silhouette demandée (chat, théière…), qui s'anime une fois réussie.

- Accroche : très visuel, compris sans explication.
- Revenus : aide en vidéo (une forme se place seule), packs de thèmes (animaux, monuments, Noël),
  « Sans pub ».
- Peu copié : un jeu célèbre existe en 3D, la version en formes plates à superposer est quasi absente.
- Réalisation : moyenne (comparer l'ombre à la silhouette sur un canvas).

### Ricochets

Lancer un galet sur un lac d'un geste : angle et force décident des rebonds. Toucher des nénuphars,
éviter les canards, atteindre l'autre rive. Niveaux courts et défi du jour.

- Accroche : un seul geste, des lancers de quelques secondes, « juste un de plus ».
- Revenus : interstitielle entre les séries, vidéo pour rejouer un lancer, galets et décors à
  collectionner.
- Peu copié : geste universel presque jamais exploité.
- Réalisation : facile à moyenne (physique simple).
