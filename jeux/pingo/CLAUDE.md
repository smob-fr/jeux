# Pingo Glisse : notes pour Claude Code

**Prototype.** Un pingouin glisse sur des collines enneigées ; la banquise fond derrière lui et finit
par le rattraper. Deux modes : **Sans fin** (aller le plus loin possible) et **Aventure** (10 mondes de
10 niveaux, arriver à l'igloo avant la fonte, 1 à 3 étoiles selon les poissons, puis selon le défi de Plume). Lis d'abord le
`CLAUDE.md` de la racine (stack, kit, monétisation, conventions).

- Origine : artefact claude.ai `EkNfEF2iAKN1aCmSrsXfkF` (novembre 2026), puis accueil, aventure,
  poissons bleus et dorés, nouvelle banquise.
- `jeu.json` : id `pingo`, `"statut": "prototype"` (le contrôle des conventions ne fait que des
  avertissements sur la monétisation). appId `fr.smob.pingo`.

## Commandes

Depuis `jeux/pingo/` :

```bash
npm run build      # installe le kit dans kit/, puis copie index.html, moteur.js, niveaux-construits.js et le kit dans www/
npm run serve      # build, puis http://localhost:8080
npm test           # build, niveaux construits à jour, vérification des niveaux, test de bout en bout (~1 min 30)
npm run niveaux    # tableau des 100 niveaux : parcours parfait, sauts, crevasses, pente max, robots simples
npm run construire # reconstruit les 100 niveaux et le niveau test (niveaux-construits.js, ~2 min)
npm run construire -- 1-3 2-5   # seulement ces niveaux (DEBUG=1 pour le détail)
```

**Les niveaux se règlent dans `outils/plans-niveaux.mjs`**, puis `npm run construire` et `npm run niveaux`.
**Après tout changement de la physique : `npm run construire`** (tous les niveaux). `npm test` échoue si
un plan a changé sans reconstruction, ou si un parcours parfait enregistré n'arrive plus au bout.

## Architecture

- `moteur.js` : le jeu sans affichage, utilisable dans le navigateur (`window.Pingo`) et sous Node
  (`require`). Collines, physique, poissons, banquise, crevasses, mondes, rejeu du parcours parfait.
  Événements envoyés à l'interface par `on(type, données)` : `poisson`, `decollage`, `salto`,
  `saltoReussi`, `atterrissage` (`parfait`, `dur`, `boum`, `tete`), `hautVol`, `balise` (sans fin), `geyser`, `roche`, `manchots`, `toboggan` (et `decollage.toboggan`), `plouf`, `gagne`.
- `niveaux-construits.js` (généré) : pour chaque niveau, relief, poissons, crevasses, appuis du pingouin
  parfait, marge, plan utilisé.
- `index.html` : écrans (accueil, comment jouer avec un petit dessin par geste, tutoriel guidé du 1-1, carte, fiche « Nouveau ! », pause, « Plouf ! »,
  « Bravo ! »), bandeau, dessin sur canvas, sons Web Audio, sauvegarde, statistiques. Aucune image,
  aucun son en fichier. Seule dépendance externe : la police Baloo 2 (Google Fonts), facultative.
- `outils/robots.cjs` : pingouins robots. À règles simples : `rien`, `debutant`, `bon` (ce que disent
  les bulles d'aide). Qui prévoient : `parfait` (recherche en faisceau) et `expert` (profils `moyen`,
  `joueur`, `expert`).
- `outils/plans-niveaux.mjs`, `outils/construire-niveaux.mjs`, `outils/verifier-niveaux.mjs` : voir plus bas.

### Moteur

- **Relief du mode sans fin** (0.40.0, demande du propriétaire : « reprends les types de bosses du mode aventure, tu as laissé
  les bosses injouables », maquette validée) : les bosses régulières du relief « parcours » (voir plus bas), générées au fur et
  à mesure (`creerTerrain({ parcours })`, `bosseParcours`), **une portion par balise** (`SANS_FIN`, `portionSF`) : jusqu'à la
  balise 1, les bosses et la vitesse maximale du 1-5, puis celles des mondes 2, 3, 4, et du monde 5 à partir de la balise 4
  (les mondes 5 à 7 ont les mêmes bosses). Tiré au hasard à chaque partie, sans obstacles. **Règles d'indulgence des niveaux**
  (`INDULGENCE` + `SANS_FIN_IND`, celles du relief « parcours » : glisse parfaite à 41°, bonus × 1,27, montée à 57 %…), au lieu
  de l'ancien réglage. Poissons : rangée au sol dans les descentes, arc au-dessus des crêtes, bleus et dorés plus haut
  (`semerParcours`). Banquise : son accélération × `BALISES.acc` (repart de zéro à chaque balise), au plus `BALISES.vitesse` × la vitesse
  maximale de la portion + `BALISES.plusVite` par balise (réglage de 0.42.0 : voir « Balises du sans fin »). En 0.40.0 (× 6,
  0,9, +60, balises rapprochées) : bon joueur 7,9 à 11,2 km, 79 à 85 % de glisses parfaites (35 % avec l'ancien relief).
- **Relief du terrain d'essai** (et du sans fin jusqu'en 0.39.0) : motifs du creux au creux, interpolés en cosinus
  (`h`, `pente`, `courbure`). Les niveaux de l'aventure, eux, sont construits (plus bas).
  - *bosse* : montée puis longue descente. **Les descentes font environ 1,8 fois les montées**, et les
    montées s'allongent avec la hauteur (pente d'au plus 30° environ) : sinon le pingouin décolle
    comme d'un tremplin, survole toute la descente et cogne la montée suivante (« Boum »).
  - *tremplin* : grand sommet (×1,5), puis 1 ou 2 petites bosses plus bas, puis une longue descente.
    Bien lancé, on survole les petites bosses ; un arc de poissons suit le vol idéal.
- **Physique** (`step`, sous-pas de 1/240 s) : au sol, la pente accélère ou freine (`G = 1150`,
  `DIVE = 3400` en plus quand on appuie au sol). **En l'air, appuyer fait piquer** (`PIQUE = 4200` : le
  pingouin redescend nettement plus vite, bascule le bec vers le bas, petit son et traînée) pour attraper
  une pente plus tôt quand on va trop loin ; plus de salto au doigt (12/12). `g.atterrissagePrevu()`
  donne où il retomberait sans appuyer (bulle « Appuie : pique ! » et robot `bon`). Frottement 0,06/s à plat ventre (on
  appuie), 0,25/s sinon. On décolle en haut d'une bosse si la vitesse est trop forte pour suivre la
  courbe et qu'on n'appuie pas.
- **Vitesse maximale souple** (`vmax` du niveau, 1 400 au 1-1 jusqu'à 2 300 ; sans fin : 1 100 puis +1
  par mètre) : les pentes n'accélèrent pas au-delà, mais les bonus la dépassent (jusqu'à +700,
  `SURVITESSE`) et l'excès s'estompe (60 %/s au sol, `ESTOMPE`). Bien enchaîner fait aller plus vite.
- **Atterrissage** : dans le sens de la descente, **à 28° près** (41° dans les niveaux, voir « Erreurs moins chères ») → « Glisse parfaite » (+12 % +100,
  jusqu'à +20 % après un vol de 1,5 s ou plus) ; sinon on garde la vitesse le long de la pente (physique
  naturelle, sans pénalité en plus : avant, un atterrissage mal aligné coûtait jusqu'à 45 % de vitesse en
  plus, ce qui rendait la glisse désagréable) et « Boum » seulement au-delà de 60° d'écart ; brutal → perte
  de vitesse (« Boum ! » si très mal aligné) ; au milieu d'un salto → « Aïe, sur la tête ! » (×0,35) ;
  chaque salto réussi → +200. Grand saut (plus de 420 au-dessus du sol) → « Haut vol ! ».
- **Poissons** : jaunes ×1 (rangées au sol, arcs), **bleus ×3** et **dorés ×5** (haut au-dessus des
  sommets, au bout des arcs des tremplins). La valeur repousse la fonte (30, 120, 220) et compte
  pour les étoiles. **Plus de turbo** (12/12, 0.21.0) : le propriétaire ne comprenait ni à quoi il servait ni
  quand l'utiliser (il se déclenchait seul à 8 poissons, et dans l'aventure il repoussait seulement la banquise).
- **Banquise d'un niveau : elle suit le pingouin parfait** (ses appuis sont rejoués au départ,
  `rejouer`) avec `marge` secondes de retard, 300 px derrière, moins ce que les poissons l'ont fait
  reculer. Pour arriver au bout, il faut rester à moins de `marge` secondes du parcours parfait.
  `g.avance` donne l'avance (ou le retard) sur lui. Sans fin : `v0 400, acc 10 × 0,7, ecart 2 500`, et des balises (plus bas).
- **Balises du sans fin** (0.38.0, demande du propriétaire : « des check point qui te permettent de reculer la banquise et de
  continuer à glisser », maquette validée). `BALISES` et `baliseX(n)` du moteur : **une balise tous les 2 500 m** depuis 0.42.0
  (demande du propriétaire : « bien trop rapprochées », « 3/4 d'un niveau de l'aventure », soit 30 à 38 s de glisse pour un bon
  joueur ; avant : 400, 850, 1 350, 1 900 m…, la 1re après 5 s). Passer une balise (`g.balises`, événement `balise`) repousse la
  banquise 2 500 px plus loin que son écart habituel (ce répit fond de 400 px/s) et son accélération repart de zéro (`g.tBalise`),
  mais elle va 120 px/s plus vite par balise passée (60 avant 0.42.0). Pour que le débutant atteigne la 1re, la banquise est plus
  douce qu'en 0.40.0 : accélération × 0,7 (× 6 avant), au plus 0,8 × la vitesse maximale (0,9). Mesuré en 0.42.0 (robots,
  graines 3, 17, 42) : bon joueur 22 à 25 km, 8 à 9 balises, ~5 min ; avec 0,1 s de retard au sol 7 à 7,5 km, 2 balises ;
  débutant (ne pique jamais) 6 à 6,7 km, 2 balises, la 1re vers 1 min. Sans `plusVite` plus fort, le bon joueur dépassait 50 km. Mesuré en 0.38.0 (ancien relief, robots, 3 tirages) : bon joueur 5,3 à 6,1 km
  et 8 à 9 balises, débutant 2,4 à 4,9 km ; depuis 0.40.0, voir « Relief du mode sans fin ». À l'écran (`drawBalises`) : arche de bois, panneau « BALISE N » rouge puis vert,
  deux lanternes ; bandeau « Balise N dans … m » ; « Balise N ! La banquise recule » et étincelles dorées ; chaque balise change
  le ciel (`skySansFin` : jour, couchant, nuit polaire, aube, soleil de minuit, glacier, puis on recommence).
  **« ▶ Repartir de la balise N »** sur l'écran « Plouf ! », une fois par partie, **contre une vidéo récompensée** (demande
  du propriétaire ; `Kit.Ads.rewarded("balise")`, `Kit.Ads.init()` au lancement, simulée dans le navigateur, identifiants
  de test de `jeu.json`). Vidéo fermée avant la fin ou absente : pas de reprise, « Réessayer la vidéo ». Sans le kit
  (fichier ouvert directement) : reprise gratuite. État gardé au passage de la balise (`g.sauver()`, puis
  `g.repartirBalise(e)` : la banquise repart loin derrière) ; l'autre choix est « Recommencer du début ». Record de
  balises : `save.bestBalises`, affiché sous « Sans fin » à l'accueil. Statistiques : `run_end` (`balises`, `reprise`),
  `run_restart`, et `ad_reward` (`place: "balise"`, envoyé par le kit).
- **Arrivée** (aventure) : drapeau à damier à la longueur du niveau, puis du plat et l'igloo.
- `creerPartie({ calcul })` : partie de calcul (robots, Plume, concurrents) sans poissons ni banquise ; `{ rejeu }` : sans banquise ;
  `sauver()` / `restaurer()` : état complet (poissons compris) pour les robots.

### Niveaux de l'aventure : construits par le vol (`outils/construire-niveaux.mjs`)

Le relief n'est pas tiré au hasard : il est **construit en faisant jouer le pingouin parfait** (recherche
en faisceau, `robots.cjs › etape`, sans plongée en l'air) au fur et à mesure.
- Départ : le pingouin part du **plateau d'une petite bosse** (en x = 0), puis bosses d'**élan**.
- Relief `[hauteur, montée, descente, plateau]` : le plateau élargit les sommets (deux points à la même hauteur).
- Ensuite, selon la vitesse du pingouin parfait au dernier creux : lent → une **bosse de glisse** ;
  rapide (plus de `saut.vitesse` × `vmax`) → un **saut calculé**, suivi de `saut.recup` bosses d'élan
  (pour se rattraper après un saut raté).
- Saut : une bosse de décollage ; on simule le vol (à `saut.tolerance` × la vitesse parfaite) et on pose
  la **bosse cible** là où il retombe, sa descente inclinée comme la trajectoire, son sommet au moins
  90 px sous le vol (jamais plus de 350 px sous le décollage). Entre les deux : un creux, ou une
  **crevasse remplie d'eau** (probabilité `saut.eau`). Chaque saut est vérifié (le pingouin parfait
  retombe proprement sur la cible), sinon recalculé.
- Rater un saut : un peu court → « Boum » contre la bosse cible ; bien trop court → l'eau, si crevasse
  (vitesse limitée à 380, pas de décollage). Plus vite que prévu → plonger en l'air pour redescendre.
- **Pentes ≤ 1 (45°)** partout (`PENTE_MAX`) : montées et parois élargies, pied des bosses cibles ≥ -300.
- Points arrondis dès la construction (le terrain enregistré est exactement celui joué).
- **Banquise** : elle suit le parcours parfait avec `marge` secondes de retard.

### Vagues (`plan.vagues`) : le modèle du début du jeu (08/12)

Validé sur dessin par le propriétaire (après des images de référence du genre « glisse sur collines ») :
**une vague continue**, sommets et creux ronds, **aucun plat, aucun flanc droit**. Chaque montée et chaque
descente est une demi-vague en cosinus entre un sommet et un creux (exactement l'interpolation du moteur).
Hauteurs, creux et largeurs varient un peu (fourchettes `VAGUES` de `construire-niveaux.mjs`) :

| Motif | Creux | Descente | Sommet | Montée |
|---|---|---|---|---|
| `N` bosse normale | 60 → 190 | 520 → 700 | 320 → 400 | 480 → 650 |
| `E1`/`E2` : élan (longue descente) puis bosse de décollage | -40 → 20 | 850 → 1 000 | 360 → 400 | 600 → 700 |
| … puis 1 ou 2 bosses basses à survoler | 90 → 140 | 480 → 560 | 250 → 290 | 480 → 560 |

Pente jamais au-delà de ~1 (largeur au moins Δh × π/2). Un niveau = une suite de motifs
(`vagues.motifs`, ex. `"N N E1 N E2"`) ou des points donnés à la main (`vagues.points`, [écart, hauteur]) ;
sa longueur vient des vagues. Le pingouin parfait (faisceau, il pique en l'air ; au sol, il fait le geste enseigné) décolle après une longue
descente et passe par-dessus 1 à 3 bosses en glisse parfaite : **les poissons suivent ses vols**. **La
banquise suit le geste enseigné** (robot `bon`), avec `marge` secondes. Mesures (08/12) : moyen, joueur et
expert finissent 1-1 à 1-3 avec 20 à 34 glisses parfaites ; le `bon` robot finit tout, le débutant finit
le 1-1. Limite connue : sans prévoir, un vol depuis un sommet retombe souvent dans la montée suivante
(« dur ») ; le bon geste est de rester appuyé par-dessus le sommet quand on n'a pas assez de vitesse pour
passer la bosse suivante.

### Relief « parcours » (`plan.parcours`, 1-1 à 1-6 depuis le 10/12, tout le monde 1 depuis le 12/12) : bosses semblables, altitude qui varie

Demande du propriétaire : des glisses « satisfaisantes » (sans décollage parfait, on passe plusieurs bosses, on
retombe dans une descente et on repart) ; vitesse **plafonnée** ; bosses de **forme sinusoïdale semblable**
(hauteur et largeur qui varient légèrement, rien d'extrême) ; c'est **l'altitude du parcours** qui varie.
- `outils/parcours.mjs` : creux et crêtes en alternance (demi-vagues en cosinus, pente ≤ 1) posés sur une ligne
  d'altitude faite de tronçons : descente (3 à 5 bosses, pente -0,2 à -0,3 : la neige s'éloigne sous le pingouin,
  un saut passe plusieurs bosses), replat, remontée (sauts plus courts). Altitude bornée (`altitude`, -900 à 500).
- **Indulgence du niveau** (`niveau.indulgence`, moteur `IND`) : après un « dur » ou un « Boum » on garde 90 %
  de la vitesse (`garde`), rester appuyé dans une montée ne garde que 30 % de la poussée (`appuiMontee`),
  retomber au fond d'un creux n'est pas une faute (`creux` : 95 % de la vitesse gardée). Raison mesurée : sans
  ça, un retard de 0,1 s au sol déclenche une dégringolade (décollage un peu lent → retombe dans une montée →
  « Boum » → saut suivant plus court…).
- **Élan après une glisse parfaite** (11/12, mêmes niveaux ; `parfaitPlein`, `garderDescente`, `monteeElan` de
  `niveau.indulgence`). Retour du propriétaire : après une glisse parfaite venue de haut, « on est comme
  ralenti », alors qu'un rebond sur un sommet repart bien. Mesuré (robot `bon`, 1-1 à 1-6) : une glisse parfaite
  partait de la vitesse le long de la pente, un « dur » ou un « Boum » de 90 % de toute la vitesse du vol : venu
  de haut, rater rapportait autant que réussir ; l'élan au-delà de la vitesse maximale s'estompait même en
  pleine descente ; surtout, retombé en bas d'une descente, le pingouin attaquait la montée raide suivante et y
  perdait 27 % de sa vitesse vers l'avant (décollage haut mais lent), alors qu'un rebond sur un sommet la garde.
  Maintenant : la glisse parfaite part d'au moins ce que garderait un atterrissage raté, puis son bonus ; l'élan
  est gardé dans les descentes (il s'estompe à plat et en montée) ; une montée ne freine qu'à 60 % (pesanteur).
  Vitesse vers l'avant après une glisse parfaite : 1 875 → 1 993 juste après, 1 363 → 1 511 au plus bas,
  1 397 → 1 556 au décollage suivant. Le creux restant vient de la forme (une montée à 45° oriente la vitesse
  vers le haut) ; freiner encore moins (45 %, 30 %) n'y change presque rien. Essai écarté : redresser l'angle
  de décollage (les vols devenaient de petits bonds). La vitesse reste plafonnée (vitesse maximale + 700).
- **Rebond sur un sommet sans gain** (11/12, `sansGain`). Retour du propriétaire, après l'élan : « presque
  pénalisant de faire une belle glisse » par rapport à un rebond sur le haut d'une bosse. Mesuré (éventail de
  joueurs, 1-1 à 1-6) : après un « dur » ou un « Boum », `garde` compte toute la vitesse, chute comprise ;
  tomber de haut sur un sommet plat changeait la chute en vitesse vers l'avant (1 330 → 1 970) et on repartait
  sans montée à gravir : 1 580 à 1 900 de moyenne sur 1,5 s, contre 1 550 après une glisse parfaite.
  Maintenant, sur un sommet (pente < 0,35, bosse bombée), un raté garde au plus la vitesse vers l'avant
  d'avant : 1 330 de moyenne. Ailleurs (montée, creux), la chute compte toujours : essayé partout, les joueurs
  un peu en retard retombaient dans l'enchaînement raté → lent → raté (rattrapés dès le 1-3).
  Vitesses inchangées (moyenne 1 450 à 1 510, pointe 2 570).
- **Bonus de glisse parfaite × 1,27** (`bonusParfait` de `niveau.indulgence`, 12/12). Retour du propriétaire : on
  avait toujours « une sorte de frein » avec ce bonus. Essai (0.19.0) : +10 % par niveau, 1-1 ×1 … 1-6 ×1,611 ; le
  propriétaire a trouvé le 1-3 (×1,21) et le 1-4 (×1,331) les plus naturels et choisi le milieu (0.20.0, 1-1 à 1-6).
  Le facteur multiplie le gain d'une glisse parfaite **et** la marge au-dessus de la vitesse maximale (700 ×
  facteur) : avant, le bonus était souvent coupé net par ce plafond, d'où l'impression de frein.
  Essai écarté : accélérer davantage en restant appuyé dans une descente après une glisse parfaite
  (`elanDescente`, toujours dans le moteur, éteint) : les sauts dépassaient les bosses, espacées pour la vitesse
  maximale, et Plume faisait 9 à 15 « Boum ».
- **Retomber dans une montée** (`gardeMontee` 0,87, 12/12). Retour du propriétaire : atterrir dans une montée
  donne l'impression de rebondir, « un petit peu moins flagrant ». Un « dur » ou un « Boum » dans une montée garde
  87 % de toute la vitesse au lieu de 90 % : juste après, 93 % de la vitesse vers l'avant d'avant au lieu de 96 %
  (une glisse parfaite : 144 %). 85 % et moins : les joueurs avec 0,2 s de retard au sol se faisaient rattraper
  (1-4, 1-6) ; supprimer l'aide (déjà essayé) les fait dégringoler.
  **Essai demandé par le propriétaire (0.21.0)** : « encore moins », −10 % par niveau : 1-1 87 %, 1-2 78 %, 1-3 70 %,
  1-4 63 %, 1-5 57 %, 1-6 51 %. Mesuré : le parcours de référence (geste enseigné, qui retombe souvent dans des
  montées) ralentit, donc la banquise aussi (1-1 32 s → 1-6 54 s, contre 32 à 41 s) ; le bon joueur ne change pas
  (30 à 37 s, 0 Boum) ; avec 0,2 s de retard au sol, rattrapé aux 1-3, 1-5 et 1-6 (enchaînement raté → lent).
  **Choix du propriétaire : le 1-5, 57 % sur 1-1 à 1-6 (0.22.0).** Mesuré : bon joueur inchangé (30 à 37 s,
  0 Boum) ; banquise plus lente (parcours de référence 42 à 53 s) ; joueurs avec 0,1 / 0,2 s de retard au sol :
  arrivent aux 1-1, 1-2, 1-4, rattrapés au 1-3 et parfois aux 1-5, 1-6 ; piqué 0,15 s en retard : rattrapé dès le 1-2.
  Avec le bonus plus fort, les sauts allaient plus loin : le bon joueur faisait 3 « Boum » au 1-1 ; graines
  choisies de nouveau (1-1 1612, 1-2 1684, 1-3 1735, 1-4 3268, 1-6 2021 ; 1-5 garde 1690).
- **Tout le monde 1 (1-1 à 1-10), bosses régulières** (12/12, 0.23.0, demande du propriétaire : « respecte bien
  la régularité des bosses pour avoir un maximum de chemin parfait »). Bosses presque identiques (hauteur ± 5,
  demi-largeur ± 15 : 1-1 [115, 125] / [460, 490] … 1-10 [152, 162] / [500, 530]), tronçons réguliers (`TRONCONS` :
  descente de 3 à 4 bosses à -0,23 / -0,27, replat de 2, remontée de 2 à 0,08 / 0,1), 2 400 → 3 500 m, vitesse
  [1 500, 1 700] → [1 800, 2 000]. Graines (`GRAINES`) : le bon joueur sans « Boum », puis la meilleure note.
  Mesuré (`eventail.mjs`) : bon joueur 30,8 → 40,5 s, 3,5 à 3,9 bosses par vol, 94 à 100 % des atterrissages dans
  une descente, 0 « Boum » sur les 10 niveaux. Joueurs avec 0,1 / 0,2 s de retard au sol : 1,1 à 3,3 bosses par vol,
  parfois rattrapés (la montée à 57 % les punit). Jusqu'en 0.24.0, la banquise suivait un parcours lent (41 à 59 s) :
  le propriétaire n'était « jamais inquiété par la banquise » et ne la voyait plus. **Depuis 0.25.0**, sur ces niveaux,
  elle suit le parcours parfait propre de Plume (28 à 38 s, 0 « Boum ») avec une marge de 10 s au 1-2 à 6 s au 1-10
  (Médium) : le bon joueur la distance facilement mais la voit ; un joueur trop lent se fait rattraper.
- **Mesure : `node outils/eventail.mjs 1-4 --svg dossier`** : un éventail de joueurs imparfaits (bon joueur ;
  bon joueur avec 0,1 / 0,2 s de retard au sol ; piqué en retard de 0,15 s ; sans piqué ; débutant) ; par
  joueur : temps, vols, vols par-dessus 2 bosses ou plus, bosses par vol, atterrissages dans une descente,
  « Boum », arrivée avec la banquise ; l'image montre le relief, les trajectoires et les points de chute.
- Le tirage du relief (`parcours.graine`) est choisi parmi 30 à 40 pour les joueurs imparfaits (note : bosses
  par vol × part des atterrissages en descente des joueurs avec 0,1 / 0,2 s de retard au sol, moins les
  « Boum »). Premier essai au 1-4 (1 980 m) validé par le propriétaire (« c'est bien mieux ») ; puis 1-1 à 1-6
  refaits ainsi, encore 50 % plus longs (2 470 → 3 160 m) et chacun différent : bosses plus hautes et plus
  larges au fil des niveaux, tronçons, vitesse [1 500, 1 700] → [1 700, 1 900]. 1-1 à 1-3 gardent le départ
  doux (`parcours.plateau: 450`, `vDepart: 150`). Graines choisies de nouveau le 11/12 avec l'élan (plus bas).
  Mesures (`eventail.mjs`, 12/12, bonus ×1,27 et `gardeMontee`) :

  | Niveau | Plume | Bon joueur | Retard 0,1 / 0,2 s au sol | Piqué 0,15 s en retard | Sans piqué, débutant |
  |---|---|---|---|---|---|
  | 1-1 | monitrice | 30,0 s, 3,1 bosses/vol, 100 % en descente, 0 Boum | 2,7-2,8, 76-88 %, 0-3 | 29 Boum, arrive | arrivent (pas de banquise) |
  | 1-2 | monitrice | 33,6 s, 3,3, 93 %, 0 | 2,5-3,1, 80-94 %, 0-2 | 28, arrive | rattrapés |
  | 1-3 | monitrice | 33,6 s, 3,2, 100 %, 0 | 2,7-3,0, 95-100 %, 0-1 | 31, arrive | rattrapés |
  | 1-4 | défi 32,5 s | 33,8 s, 3,3, 100 %, 0 | 2,9-3,3, 89-94 %, 0-1 | 28, arrive | rattrapés |
  | 1-5 | défi 33,9 s | 36,1 s, 3,3, 94 %, 0 | 3,1-3,5, 83-100 %, 0-2 | 38, arrive | rattrapés |
  | 1-6 | défi 34,2 s | 36,8 s, 3,2, 100 %, 0 | 2,8, 84-95 %, 1-2 | 36, arrive | rattrapés |

  (10/12, avant l'élan : 1,6 à 2,8 bosses par vol avec du retard au sol, 0 à 5 Boum, rattrapé au 1-4 à 0,2 s.)
  Point faible connu : le joueur qui pique 0,15 s trop tard fait 28 à 38 « Boum » (il arrive quand même).
- Le geste enseigné (robot `bon` enregistré par tranches de 1/60 s) fait beaucoup de « Boum » sur ce relief ;
  depuis 0.25.0, sur les niveaux « parcours », la référence de la banquise est donc le parcours parfait propre
  (`construire-niveaux.mjs` : `pf = pfPoissons`). Vérification : aucun « Boum » au 1-1 et sur ces niveaux.
- Plume (monitrice ou défi) rejoue le parcours parfait **sans « Boum »** (faisceau avec pénalité `boum` de
  `robots.cjs`), qui place aussi les poissons. (Les Boum coûtant peu, le faisceau sans pénalité cognait partout.)
- Premier essai écarté : `outils/vols.mjs` (relief dessiné sous l'enveloppe des vols de l'éventail, petites
  bosses en escalier) ; le propriétaire préfère des bosses semblables.

### Monde 2 : bosses régulières et grandes descentes (relief « parcours », 0.30.0)

Choix A du propriétaire (maquette validée), après la 0.29.0 : « les bosses ne sont pas régulières comme dans le
niveau 1 où on avait du plaisir à glisser, là c'est galère, les vitesses de saut sont aléatoires ».
- **Même relief que le monde 1** (`outils/parcours.mjs`) : bosses presque identiques, un peu plus grandes (2-1
  [158, 166] / [510, 530] … 2-10 [170, 178] / [530, 550]), vitesse plafonnée [1 900, 2 050] → [2 000, 2 150],
  3 000 → 3 700 m.
- **La nouveauté : de grandes descentes** de 4-5 bosses (2-1 à 2-4) puis 5-6 bosses, pente -0,25 à -0,32
  (`descente` de `parcours`), qu'on survole d'un coup (bon joueur : 3,5 à 4,3 bosses par vol, jusqu'à 5). Altitude libre
  vers le bas (`altitude: [-8000, 500]`), sinon les remontées forcées coupaient les grandes descentes. Essai écarté : pentes
  -0,3 à -0,42 (les joueurs avec 0,1 / 0,2 s de retard ratent beaucoup plus d'atterrissages).
- Graines (`GRAINES2`) choisies parmi 40 à 90 comme au monde 1 : le bon joueur sans « Boum », puis la meilleure note
  des joueurs avec 0,1 / 0,2 s de retard au sol.
- **Plume (défi × 0,95 → × 0,99) et la banquise** suivent le parcours parfait propre, comme au monde 1 (29,6 à 36,7 s).
  Marge (`MARGES2`) : l'écart mesuré du bon joueur + 3,5 s (2-1) → 2,5 s (2-10), soit 3,5 à 6,4 s.
- Mesures (`eventail.mjs`, Médium) : bon joueur 32,5 → 37,7 s, 85 à 100 % des atterrissages en descente, 0 « Boum »,
  il arrive partout ; avec 0,1 / 0,2 s de retard au sol, 2 à 3,4 bosses par vol mais rattrapé presque partout (comme
  aux 1-8 et 1-10, encore plus durs pour eux).
- Fiche « Nouveau ! » du 2-1 : « Les grandes descentes » (`NOUVEAUX.descentes`, vignette d'un vol au-dessus d'une
  descente de bosses). **Pas de crevasses** au monde 2 (peut-être au monde 3).
- **Historique** : 0.28.0, relief « crescendo » (`outils/crescendo.mjs`, plus utilisé) : séries de sauts de 1, 2, 3
  puis 4 bosses séparées par une grande colline (« on s'ennuie », colline inutile, Plume « largement battue »,
  banquise « jamais une menace ») ; 0.29.0, figures de sauts (escalier, cadence, montagnes russes, grand tremplin,
  escalier à l'envers), une bosse calculée par saut et une vitesse qui variait de 1 100 à 2 100 : refusé (ci-dessus).

### Monde 2 : un nom, un décor et des objets par niveau (0.31.0)

Retour du propriétaire : « on ne reconnaît pas les niveaux entre eux, les mondes sont monotones ». Pistes A et B
validées sur maquette.
- **A, identité** (`IDENTITES2` de `plans-niveaux.mjs` → `niveau.nom`, `niveau.decor`) : au départ, « Niveau 2-3 » puis le
  nom sur une 2ᵉ ligne (`titreNiveau`, toast `.titre`, 2,2 s ; aussi dans la pause et l'écran de fin) ; derrière les
  collines, sous le ciel du couchant, un **décor lointain** propre au niveau (`DECORS` et `drawDecor` d'`index.html`,
  parallaxe `DEC_PROF` 0,03 depuis 0.31.1, à la place de la rangée d'icebergs la plus proche) :

  | Niveau | Nom | Décor (`decor`) | Objets |
  |---|---|---|---|
  | 2-1 | L'Entrée du Fjord | `fjord` : falaises, mer | glace 2 |
  | 2-2 | Le Phare | `phare` : phare rayé, faisceau qui tourne | glace 3 |
  | 2-3 | Les Barques des Pêcheurs | `barques` : barques, mâts et filets | glace 4 |
  | 2-4 | Le Glacier Bleu | `glacier` : front de glacier, blocs | tremplin 2 |
  | 2-5 | La Cascade Gelée | `cascade` : colonnes de glace entre deux falaises | tremplin 2, glace 2 |
  | 2-6 | La Baie des Phoques | `phoques` : phoques endormis (« z »), baleine qui souffle | poudreuse 2 |
  | 2-7 | Les Grands Sapins | `sapins` : forêt de sapins enneigés | poudreuse 2, glace 2 |
  | 2-8 | Le Pont de Glace | `pont` : arche de glace naturelle | tremplin 2, poudreuse 2 (1 tremplin posé) |
  | 2-9 | Le Brouillard du Soir | `brouillard` : silhouettes et nappes de brume | les trois |
  | 2-10 | Le Village des Pingouins | `village` : igloos, fumées, guirlande de lanternes | les trois |

- **B, objets sur la piste** (`niveau.zones`, `[type, x début, x fin]`, moteur : `GLACE`, `TREMPLIN_VY`, `POUDRE`) :
  - **plaque de glace** (`g`, bande bleue brillante, reflets) : au sol, +650/s de poussée (450 en 0.31.0) et +250 de
    vitesse maximale (essai à +900 / +450 : le bon joueur arrivait trop vite et cognait la montée suivante) ; sur deux
    bosses d'un replat ou d'une remontée ;
  - **tremplin de glace** (`t`, glace bleue avec un rebord au sommet, chevrons) : au décollage, +420 de vitesse vers le
    haut (520 en 0.31.0 ; éclats bleus et son `Sound.tremplin`) ; sur la crête qui ouvre une descente ;
  - **poudreuse** (`p`, neige épaisse et granuleuse) : au sol, freine (×(1 − 1,8/s), 1,1 en 0.31.0) ; de la 2ᵉ à la
    4ᵉ crête d'une descente : on la survole.
  - Posés sur le relief construit, avant le parcours parfait (Plume, poissons et banquise en tiennent compte) :
    `outils/objets.mjs` donne les emplacements possibles (`candidats`) et un ordre réparti sur le niveau
    (`ordreReparti`) ; le constructeur pose **un objet à la fois** et ne le garde que si le **robot `bon` ne fait
    toujours aucun « Boum »** (0.31.1 ; en 0.31.0, 16 répartitions toutes faites : au 2-8, aucune ne passait, alors
    qu'un seul tremplin sur quatre emplacements gêne). Il peut donc en manquer (2-8 : 1 tremplin sur 2).
  - Fiches « Nouveau ! » (`NOUVEAUX`, vignettes) : glace au 2-1 (après « Les grandes descentes » : `nouveau` peut être
    une liste, les fiches passent l'une après l'autre), tremplin au 2-4, poudreuse au 2-6.
- **On sent les objets** (0.31.1, retour du propriétaire : « on ne sent pas trop les effets ») : `majEffetsZones` d'`index.html`.
  Glace : son « fiiii » (`Sound.glace`) et éclats bleus à l'entrée, puis Pingo brille, laisse une traînée bleue
  (`traineeGlace`) et des éclats. Poudreuse : son étouffé (`Sound.poudre`) et gerbe de neige à l'entrée, neige projetée
  devant lui, et il y est à moitié enfoui (monticule dessiné devant lui).
- **Hauts sauts toujours à l'écran** (0.31.1, « on monte super haut, on ne voit plus le pingouin ») : la caméra recule
  jusqu'à 2 fois plus loin (`updateCam`, `base × 0,5`), puis suit Pingo vers le haut pour qu'il ne passe jamais au-dessus
  de 15 % de l'écran.
- **Fond presque immobile** (0.31.1, « ça scintille, ça fait très mal aux yeux ») : décor `DEC_PROF` 0,3 → 0,03 (sur
  téléphone, ~190 → ~20 px/s), icebergs 0,18 / 0,38 → 0,015 / 0,03 dans tous les mondes, faisceau du phare 3 fois plus lent.
- Mesures (`eventail.mjs`, Médium, 0.31.1) : bon joueur 32,3 → 38,4 s, 0 « Boum », il arrive partout ; joueurs avec
  0,1 s de retard au sol : rattrapés (comme en 0.30.0).

### Monde 1 : un nom et un décor par niveau (0.32.0)

Demande du propriétaire (« finis d'abord le monde 1 »), maquette validée : comme la partie A du monde 2, **sans objets**
(le monde 1 reste celui où l'on apprend la glisse ; relief, Plume et banquise inchangés). `IDENTITES1` de
`plans-niveaux.mjs` ; décors dans `DECORS` d'`index.html`, sous le ciel bleu de jour, mer lointaine bleue
(`drawMerLointaine` : mauve au couchant du monde 2). Animations lentes seulement (mouettes, fumée, éolienne, ballon,
morses qui respirent, ours qui marchent, manchots qui sautillent, feu d'artifice qui s'ouvre doucement, sans flash).
`dx` d'un décor : décalage d'une fraction de période, pour qu'un élément soit vers le milieu de l'écran au départ.

| Niveau | Nom | Décor (`decor`) |
|---|---|---|
| 1-1 | La Petite Plage | `plage` : galets, vagues, mouettes |
| 1-2 | Les Icebergs | `icebergs` : grands icebergs qui flottent |
| 1-3 | La Colonie | `colonie` : manchots debout sur la glace |
| 1-4 | Le Camp des Explorateurs | `camp` : tentes, fanion, traîneau |
| 1-5 | Le Brise-Glace | `brisglace` : bateau rouge qui fume, glace cassée |
| 1-6 | Les Morses | `morses` : famille de morses sur un bloc de glace |
| 1-7 | La Station Météo | `meteo` : cabane, éolienne, ballon-sonde |
| 1-8 | Les Ours Blancs | `ours` : une ourse et son ourson |
| 1-9 | Les Montagnes Blanches | `montagnes` : chaîne enneigée |
| 1-10 | La Fête de la Banquise | `fete` : fanions, manchots qui applaudissent, feux d'artifice |

### Monde 3 : la nuit polaire, flaques d'eau et rafales de vent (0.33.0)

Maquettes validées par le propriétaire (« Ok monde 3 », puis renards refaits, et flaques d'eau « uniquement à des endroits
où on n'est pas assez tombé », « une double punition pour avoir fait des mauvais sauts »).
- **Glisses refaites** comme aux mondes 1 et 2 : relief « parcours » (bosses régulières, grandes descentes de 5-6 bosses,
  pente -0,27 à -0,32), un peu plus grandes (3-1 [172, 180] / [540, 560] … 3-10 [180, 188] / [555, 575]), vitesse
  [2 050, 2 200] → [2 150, 2 300], ~3 300 → 3 900 m. **Plus de crevasses** (sauts calculés jusqu'en 0.32.0). Plume (défi
  × 0,96 → × 0,99) et la banquise suivent le parcours parfait propre ; marge `MARGES3` 5 → 4 s.
- Graines (`GRAINES3`) choisies parmi 45 par niveau : bon joueur sans « Boum » (tous les « Boum », même sur un vol court),
  puis la meilleure note des joueurs avec 0,1 / 0,2 s de retard au sol. Attention : la longueur du niveau vient du relief
  (`long` recalculé par le constructeur), et la vitesse maximale en dépend ; un essai de graine doit faire de même.
- **Flaques d'eau** (`e`, `FLAQUE` du moteur) : au fond d'un creux d'une descente (de 170 px avant le point bas à 230 px
  après). Toucher la neige dedans : **double punition**, la vitesse × 0,45 (au moins la vitesse minimale) **et** l'appui
  ne compte plus pendant 1 s (`p.trempe` : Pingo s'ébroue, gouttes). « Plouf ! » (gardé même avec peu de texte), éclaboussures,
  `Sound.flaque`. Placement (`construire-niveaux.mjs`) : d'abord les creux où retombent le plus souvent les joueurs
  imparfaits (bon joueur avec 0,1 / 0,2 s de retard au sol, piqué 0,15 s en retard), et seulement si le bon joueur n'y
  tombe jamais (une flaque compte comme un « Boum »). Mesuré : les joueurs imparfaits y tombent 1 à 2 fois par niveau.
- **Rafales** (`d` dans le dos, `f` de face, `VENT` 250 px/s²) : en l'air seulement, au-dessus d'une descente (entière ou
  une moitié) ; dans le dos, Pingo vole plus loin, de face moins loin. Voile jaune ou bleu, traits de neige qui filent,
  flèches « »» » / « «« », neige autour de Pingo, `Sound.vent`. `atterrissagePrevu` en tient compte (bulles, robot `bon`).
  À 380, le bon joueur cognait presque partout (les sauts sont réglés au plus juste) ; à 250, il reste au moins deux
  emplacements propres par niveau. Une rafale peut passer au-dessus d'un objet au sol.
- Objets par niveau (`IDENTITES3`) et fiches « Nouveau ! » (`NOUVEAUX`, vignettes) : flaques au 3-2, vent dans le dos au
  3-4, vent de face au 3-6.

  | Niveau | Nom | Décor (`decor`) | Objets posés |
  |---|---|---|---|
  | 3-1 | La Nuit Tombe | `lune` : grande lune, reflet sur la mer | glace 2, tremplin, poudreuse |
  | 3-2 | Les Aurores | `aurores` : rideaux verts et violets qui ondulent | flaques 3 |
  | 3-3 | La Baie Gelée | `baie` : bateaux pris dans la glace, lanternes | flaques 2, tremplin, glace 2 |
  | 3-4 | Le Vent du Nord | `ventnord` : sapins penchés par le vent | vent dans le dos 2 |
  | 3-5 | Les Étoiles Filantes | `filantes` : une étoile file lentement de temps en temps | vent dans le dos 1 (sur 2), flaques 2, glace |
  | 3-6 | L'Observatoire | `observatoire` : dôme, télescope qui bouge doucement | vent de face 2 |
  | 3-7 | Les Renards Polaires | `renards` : renards blancs qui trottent (`renardLoin`, dessin de la 2ᵉ maquette) | vent de face 2, flaques 2, poudreuse |
  | 3-8 | Les Harfangs | `harfangs` : chouettes blanches sur des poteaux | vent dans le dos, vent de face 2, flaques 2 |
  | 3-9 | La Tempête de Neige | `tempete` : nappes de neige, flocons qui filent | tout : vents, flaques 2, tremplin, poudreuse, glace |
  | 3-10 | La Fête des Lanternes | `lanternes` : igloos allumés, guirlande de lanternes | tout : vents 3, flaques 3, tremplin, poudreuse, glace 2 |

- Mesures (`eventail.mjs`, Médium) : bon joueur 32,3 → 39,5 s, 0 « Boum », 92 à 100 % des atterrissages en descente, il
  arrive partout ; avec 0,1 / 0,2 s de retard au sol, rattrapé presque partout (comme au monde 2).

### Monde 4 : le Grand Glacier, à l'aube, bosses d'élan et grandes flaques (0.34.0)

Demande du propriétaire, après le monde 3 (« glisse plutôt bien », « les flaques ne gênent pas ») : monter la difficulté, un
monde « où il faut faire des glisses sur les bonnes bosses pour finir le niveau avant que l'iceberg ne rattrape Pingo ».
Maquette validée (« Ok, développe le monde 4 »).
- **Relief** « parcours » comme au monde 3, un peu plus grand (4-1 [180, 188] / [555, 575] … 4-10 [188, 196] / [570, 590]),
  vitesse [2 150, 2 300] → [2 250, 2 400], ~3 450 → 4 050 m. Graines `GRAINES4`, choisies comme au monde 3.
- **Bosses d'élan** (`o`, `ELAN` du moteur) : la descente d'une bosse brille en doré (bande dorée et étincelles). Y retomber
  en glisse parfaite : vitesse × 1,25 de plus, jusqu'à 450 au-dessus de la limite habituelle ; « Élan ! », son qui monte,
  étincelles dorées derrière Pingo (`elanBrille`). Placement (`construire-niveaux.mjs`) : une à une, là où **le bon joueur de
  l'éventail** (`JOUEURS.bon`, plus proche d'un vrai joueur que le robot `bon`) retombe en glisse parfaite ; gardée seulement
  s'il la prend vraiment, sans « Boum » ni flaque ; les objets posés ensuite ne doivent pas lui en faire manquer une.
- **La banquise suit le parcours parfait, qui prend toutes les bosses d'élan**, avec une marge plus courte (`MARGES4`, 3 s au
  4-1 → 2,5 s au 4-10, contre 5 → 4 s au monde 3). Sans les élans, elle rattrape Pingo. Plume (défi × 0,97 → × 0,99) aussi.
- **Grandes flaques** (`plan.flaqueLarge`, `niveau.flaque`) : de 300 px avant le point bas du creux à 330 px après (170 / 230 au
  monde 3), vitesse × 0,3 (au lieu de × 0,45) et 1,5 s sans appui (au lieu de 1 s).
- Rafales et objets du monde 2 mélangés. Fiches « Nouveau ! » : bosses d'élan au 4-1, grandes flaques au 4-2.
- Ciel de l'aube (`AUBE` d'`index.html`, hors du cycle du mode sans fin), mer lointaine lilas, carte en lilas et corail.
- **Correction (monde 3 aussi)** : `zoneEn(x)` donne l'objet au sol, `zoneEn(x, true)` la rafale. Avant, seule la première zone
  trouvée comptait : une flaque sous une rafale ne faisait rien (3-5, 3-7, 3-8, 3-10 : d'où « 0 flaque » mesuré au 3-5 et au
  3-8). Monde 3 reconstruit (mêmes objets).

  | Niveau | Nom | Décor (`decor`) | Objets posés (bosses d'élan prises par le bon joueur) |
  |---|---|---|---|
  | 4-1 | L'Aube Rose | `aube` : soleil levant sur la mer, nuages roses | élan 3 |
  | 4-2 | Les Séracs | `seracs` : tours de glace penchées | élan 3, flaques 3 |
  | 4-3 | Le Lac Gelé | `lac` : lac gelé, cabane de pêche, trou dans la glace | élan 2 (sur 3), flaques 2, tremplin, glace |
  | 4-4 | Les Narvals | `narvals` : narvals qui remontent respirer | élan 2 (sur 4), flaques 2 (pas de place pour le vent dans le dos) |
  | 4-5 | Les Grottes de Glace | `grottes` : entrées de grottes bleues, stalactites | élan 2 (sur 4), vent de face, flaques 3, poudreuse |
  | 4-6 | Le Col du Vent | `col` : deux sommets, panneau, panache de neige | élan 3 (sur 4), vents, flaques 2 |
  | 4-7 | Les Bœufs Musqués | `boeufs` : troupeau qui broute | élan 4, flaques 3, tremplin, glace |
  | 4-8 | Le Glacier Suspendu | `suspendu` : glacier qui déborde d'une falaise, gouttes | élan 3 (sur 5), vent de face, flaques 3, poudreuse |
  | 4-9 | Les Sommets Dorés | `sommets` : pics dorés par le soleil | élan 5, vents, flaques 3, tremplin, glace |
  | 4-10 | Le Toit du Monde | `toit` : grand sommet, fanion, mer de nuages | élan 4 (sur 5), vents, flaques 4, tremplin, poudreuse, glace |

- Mesures (Médium) : le bon joueur prend toutes les bosses d'élan posées, sans « Boum » ni flaque, et arrive partout (31 à
  38,6 s). Les joueurs avec 0,1 / 0,2 s de retard au sol ne prennent que 0 à 2 élans, tombent dans 0 à 2 flaques et sont
  rattrapés partout, souvent tôt (10 à 30 s). À confirmer en jouant : c'est nettement plus dur que le monde 3.

### Monde 5 : l'Archipel, sous le soleil de minuit, ponts de neige et phoques (0.35.0)

Demande du propriétaire (« Maquette monde 5 », puis « Ok développe ») : encore un cran au-dessus du monde 4.
- **Relief** « parcours » comme au monde 4, un peu plus grand (5-1 [188, 196] / [570, 590] … 5-10 [196, 204] / [585, 605]),
  vitesse [2 250, 2 400] → [2 350, 2 500], ~3 650 → 4 250 m. Graines `GRAINES5` ; aux 5-2 et 5-3, les premières choisies
  laissaient le bon joueur 4 à 5 s derrière le parcours parfait (rattrapé) : remplacées (retard 0,7 s).
- **Ponts de neige fragiles** (`n`, `PONT` du moteur, à partir du 5-2) : une crevasse au fond d'un creux, de 260 px avant le
  point bas à 300 px après, couverte d'une fine couche de neige fissurée. Toucher la neige dessus : « Crac ! Plouf ! », la
  vitesse × 0,3 (au plus 500) et 1,8 s sans appui (Pingo nage) ; le pont reste cassé (eau et morceaux qui flottent).
- **Phoques qui font la sieste** (`s`, `PHOQUE`, à partir du 5-5) : au point bas d'un creux (de 90 px avant à 110 px après),
  des « z ». Toucher la neige dessus : le phoque se réveille (tête levée, « ! »), « Boum ! », vitesse × 0,35.
- Placés comme les flaques : d'abord les creux où retombent les joueurs imparfaits, jamais là où passe le bon joueur.
- **Parcours parfait propre** (`plan.parcoursPropre`, monde 5) : si le parcours parfait (Plume, banquise) tombe quand même dans
  une flaque, un pont ou sur un phoque, l'obstacle est retiré et le parcours recalculé (5-7 : 2 ponts, 5-10 : un phoque).
  Pas au monde 4 : aux 4-5 et 4-8, la flaque où il tombe ralentit la banquise ; sans elle, le bon joueur était rattrapé au 4-5.
- Bosses d'élan, grandes flaques, rafales et objets des mondes précédents mélangés ; marge `MARGES5` 2,5 → 2 s ; Plume défi
  × 0,98 → × 0,99. Ciel du soleil de minuit (`MINUIT` d'`index.html`), mer turquoise, carte bleu et or.

  | Niveau | Nom | Décor (`decor`) | Objets posés |
  |---|---|---|---|
  | 5-1 | Le Soleil de Minuit | `minuit` : soleil bas sur l'horizon, reflet doré | élan 3, flaque |
  | 5-2 | Les Ponts de Neige | `ponts` : arches de neige au-dessus de l'eau | élan 3, ponts 3 |
  | 5-3 | Les Îles Blanches | `iles` : îles enneigées sur la mer | élan 4, ponts 2, flaque, tremplin |
  | 5-4 | Les Macareux | `macareux` : macareux sur une falaise, un qui vole | élan 1 (sur 4), ponts 2, vent dans le dos, glace |
  | 5-5 | Les Phoques Barbus | `barbus` : phoques barbus sur une plaque de glace | élan 4, phoques 3 |
  | 5-6 | Les Bélugas | `belugas` : bélugas qui remontent souffler | élan 2 (sur 5), ponts 2, phoques 2 |
  | 5-7 | La Grande Crevasse | `crevasse` : glacier fendu d'une grande fente bleue | élan 5, ponts 2 (sur 4), vent de face |
  | 5-8 | Les Orques | `orques` : orques qui passent (ailerons) | élan 5, ponts 2, phoques 2, flaque, poudreuse |
  | 5-9 | Le Chemin des Îles | `chemin` : îlots, tas de pierres, passerelles de bois | élan 3 (sur 6), ponts 2, phoques 2, vents, tremplin |
  | 5-10 | La Fête de Minuit | `fete5` : manchots qui dansent, cerfs-volants | élan 4 (sur 6), ponts 3, phoques 2 (sur 3), flaque, vents, glace |

- Mesures (Médium) : le bon joueur prend toutes les bosses d'élan posées, ne touche ni pont, ni phoque, ni flaque, et arrive
  partout (31,7 à 37,2 s, au plus 1,4 s de retard sur le parcours parfait, pour 2 à 2,5 s de marge). Les joueurs avec 0,1 / 0,2 s
  de retard au sol tombent dans 0 à 3 ponts ou sur un phoque et sont rattrapés partout (entre 10 et 33 s).

### Monde 6 : les Hauts Sommets, brouillard et boules de neige (0.37.0)

Demande du propriétaire (« Maquette monde 6 », puis « Pas forcément un niveau plus dur que le 5, on peut garder la difficulté
du 5 mais avec des variantes d'obstacles », puis « Ok développe »).
- **Même difficulté que le monde 5** : chaque 6-i reprend le plan du 5-i (relief, vitesse, marge 2,5 → 2 s, défi de Plume),
  avec un autre tirage (`GRAINES6`, choisi comme au monde 5 ; aux 6-1 et 6-5, le premier laissait le bon joueur 3 à 5 s
  derrière : remplacés, 7389 et 7390). Ponts, phoques, flaques, rafales et objets reviennent, 2 à 4 obstacles par niveau.
- **Brouillard** (`plan.brouillard` nappes → `niveau.brouillard`, `[x début, x fin]`, à partir du 6-2) : rien ne change pour
  la physique. À l'écran (`drawBrouillard` d'`index.html`), une nappe blanche (bords fondus, nuages qui dérivent, sous le
  bandeau du haut) cache la piste et ses obstacles ; on devine à peine la ligne de la neige (pointillés pâles). Les bosses
  d'élan dorées, les poissons et Plume restent par-dessus. Le constructeur pose chaque nappe autour d'un obstacle (de 1 100 px
  avant à 400 px après), réparties sur le niveau, sinon autour d'une bosse d'élan ; 85 à 103 m chacune.
  Essai écarté : une éclaircie autour de Pingo (elle faisait une bulle bleue dans le brouillard).
- **Boules de neige** (`r`, `BOULE` du moteur, à partir du 6-5) : quand Pingo approche de la bosse, la boule part du sommet,
  dévale la descente (de plus en plus vite, traits de vitesse, `Sound.roule`) et s'arrête au fond du creux, là où la physique
  la compte (de 200 px avant le point bas à 60 px après). Retomber dessus : elle éclate (tas de neige), « Boum ! », vitesse × 0,4.
  Placées comme les phoques (là où retombent les joueurs imparfaits, jamais le bon joueur ni le parcours parfait).
- Ciel bleu glacier (`SOMMETS` d'`index.html`), carte bleu glacier. Fiches « Nouveau ! » : brouillard au 6-2, boules au 6-5.

  | Niveau | Nom | Décor (`decor`) | Objets posés | Brouillard |
  |---|---|---|---|---|
  | 6-1 | Le Camp de Base | `base` : tentes, fanion | élan 3, pont, phoque | — |
  | 6-2 | La Mer de Nuages | `nuages` : sommets au-dessus d'une mer de nuages | élan 3, ponts 2 | 2 nappes |
  | 6-3 | Le Refuge | `refuge` : cabane de bois, fumée, fenêtre allumée | élan 4, phoques 2, flaque, tremplin | 1 |
  | 6-4 | Les Chèvres des Neiges | `chevres` : chèvres blanches sur les rochers | élan 3 (sur 4), ponts 2, phoque, vent dans le dos | 1 |
  | 6-5 | Les Boules de Neige | `boules` : bonshommes et tas de boules | élan 2 (sur 4), boules 3 | — |
  | 6-6 | Le Téléphérique | `telepherique` : câble, cabine rouge qui monte | élan 4 (sur 5), ponts 2, boules 2 | 1 |
  | 6-7 | Le Col des Brumes | `brumes` : un col, nappes de brume | élan 3 (sur 5), boules 2, phoque, vent de face | 3 |
  | 6-8 | Les Lagopèdes | `lagopedes` : oiseaux blancs qui picorent | élan 4 (sur 5), boules 2, pont, flaque, poudreuse | 2 |
  | 6-9 | L'Arête | `arete` : arête en dents de scie | élan 5 (sur 6), boules 2, phoques 2, vents | 2 |
  | 6-10 | Le Sommet | `sommet6` : grand sommet, fanion, manchots qui fêtent | élan 3 (sur 6), ponts 2, phoque, boule (sur 3), glace | 3 |

- Mesures (Médium) : le bon joueur prend toutes les bosses d'élan posées, ne touche aucun obstacle et arrive partout (32,5 à
  36,5 s, au plus 1 s de retard sur le parcours parfait). Les joueurs avec 0,1 / 0,2 s de retard au sol tombent dans 0 ou 1
  obstacle et sont rattrapés partout (11 à 30 s), comme au monde 5.

### Monde 7 : la Forêt Boréale, sapins enneigés et congères (0.39.0)

Demande du propriétaire (« tu peux faire le monde 7 (j'en voudrais au total 10) », maquette validée : « Ok développe »).
- **Même difficulté que les mondes 5 et 6** : chaque 7-i reprend le plan du 5-i (relief, vitesse, marge 2,5 → 2 s, défi de
  Plume), autre tirage (`GRAINES7`, choisi comme au monde 6 ; 7-7 et 7-9 remplacés : au 7-9 le bon joueur était rattrapé, au
  7-7 le parcours parfait passait dans les sapins, qui étaient retirés). 2 à 4 obstacles par niveau, mélangés aux anciens.
- **Sapins enneigés** (`a`, `SAPIN` du moteur, à partir du 7-2) : sur une crête au milieu d'une descente (pas la première,
  où l'on est encore au sol), de 60 px avant le sommet à 60 px après. **Premier obstacle qui se touche en l'air** : à moins de
  240 px au-dessus de la neige, en vol ou au sol (`toucherSapin`, une fois par sapin, `p.sapin`), « Boum ! », vitesse × 0,5
  (en l'air, la chute vers le haut est coupée), la neige du sapin tombe sur Pingo. Dessiné à sa vraie hauteur, vert sombre avec
  un contour (pour ne pas le confondre avec les sapins du décor) ; touché, il tremble, perd sa neige, un tas à son pied.
  `zoneEn` ne le compte pas comme objet au sol (une bosse d'élan peut commencer sous lui). Placement : d'abord les crêtes que
  les joueurs imparfaits passent trop bas (à moins de 240 px), jamais le bon joueur ni le parcours parfait.
- **Congères** (`c`, `CONGERE`, à partir du 7-5) : au fond d'un creux (de 220 px avant le point bas à 200 px après), un gros
  tas de neige molle bosselé. Toucher la neige dedans : « Pouf ! » (gardé avec peu de texte), vitesse × 0,5 et 1 s sans appui
  (Pingo s'ébroue, comme une flaque). Placées comme les flaques.
- Ciel gris-bleu de neige (`FORET` d'`index.html`), **gros flocons** en plus des flocons habituels, forêts lointaines
  (`sapinLoin`), carte vert sapin. Fiches « Nouveau ! » : sapins au 7-2, congères au 7-5. Sons `Sound.sapin`, `Sound.congere`.

  | Niveau | Nom | Décor (`decor`) | Objets posés |
  |---|---|---|---|
  | 7-1 | La Lisière | `lisiere` : orée de la forêt | élan 3, phoque, boule |
  | 7-2 | Les Sapins Blancs | `sapinsblancs` : sapins très enneigés | élan 3, sapins 2 (sur 3 : un retiré, sur le parcours parfait) |
  | 7-3 | Les Écureuils | `ecureuils` : écureuil roux qui sautille | élan 3 (sur 4), sapins 2, pont, tremplin |
  | 7-4 | La Cabane des Bûcherons | `cabane` : cabane, cheminée qui fume, bûches | élan 3 (sur 4), sapins 2, phoque, vent dans le dos |
  | 7-5 | Les Congères | `congeres` : tas de neige entre les sapins | élan 3 (sur 4), congères 3 |
  | 7-6 | Les Élans | `elans` : un élan (l'animal) qui broute | élan 4 (sur 5), congères 2, sapins 2 |
  | 7-7 | La Clairière | `clairiere` : rayon de soleil entre les sapins | élan 2 (sur 5), sapins 2, congère, boule, vent de face |
  | 7-8 | Les Chouettes Lapones | `chouettes` : chouette grise sur un arbre mort | élan 3 (sur 5), sapin (sur 2), congères 2, pont, poudreuse |
  | 7-9 | Le Ruisseau Gelé | `ruisseau` : ruisseau gelé qui brille | élan 5 (sur 6), sapin (sur 2), congère, flaque, vent dans le dos |
  | 7-10 | La Fête de la Forêt | `fete7` : grand sapin aux lanternes, manchots qui dansent | élan 4 (sur 6), sapins 3, congères 2, pont, glace |

- Mesures (Médium) : le bon joueur prend toutes les bosses d'élan posées, ne touche ni sapin ni congère et arrive partout
  (32,2 à 36,2 s, au plus 1,85 s de retard sur le parcours parfait au 7-6, pour 2,2 s de marge ; 0,4 à 1,3 s ailleurs). Les joueurs
  avec 0,1 / 0,2 s de retard au sol touchent 0 à 2 sapins ou congères et sont rattrapés partout (10 à 27 s), comme aux mondes 5 et 6.

### Monde 8 : la Terre des Geysers, geysers et roches noires (0.41.0)

Demande du propriétaire (« Maquette monde 8 », puis « Ok développe »).
- **Même difficulté que les mondes 5 à 7** : chaque 8-i reprend le plan du 5-i, autre tirage (`GRAINES8` ; 8-2, 8-3, 8-5, 8-6,
  8-9 remplacés : le bon joueur y était 3 à 4 s derrière le parcours parfait).
- **Geysers** (`y`, `GEYSER` du moteur, à partir du 8-2) : au fond d'un creux (140 px de part et d'autre du point bas), zone
  `[type, x début, x fin, t0]`. Le jet jaillit **toutes les 3 s pendant 1,5 s** (`geyserActif`, à partir de `t0`). Passer dedans
  pendant qu'il jaillit, à moins de 420 px de la neige : « Hop ! », Pingo est projeté vers le haut (vy 900) et vers l'avant
  (+400) ; une fois par geyser (`p.geyser`). Trop tôt ou trop tard : rien. C'est un **bonus de rythme** : le constructeur les
  pose **avant les bosses d'élan**, là où passe le bon joueur de l'éventail (`t0` réglé pour qu'il arrive en plein jet, 1 s
  après le début), et ne les garde que s'il les prend sans « Boum » ; un geyser qu'il ne prend plus à la fin (les objets posés
  ensuite ont changé son passage) est retiré. Sans le +400 vers l'avant, le jet faisait retomber Pingo dans une montée et le
  ralentissait. **La banquise suit le parcours parfait, qui prend les geysers** (en général). À l'écran : cratère, vapeur, il
  **bouillonne 0,7 s avant** de jaillir, puis le jet monte à sa hauteur d'action ; `Sound.geyser`, gerbe d'eau.
- **Roches noires** (`k`, `ROCHE`, à partir du 8-5) : au fond d'un creux (220 px de part et d'autre du point bas), la neige a
  fondu. Toucher la roche au sol : « Aïe, ça frotte ! », vitesse × 0,5 (une fois par passage, `p.roche`), compte comme un
  « Boum » pour le constructeur. Placées comme les flaques. `Sound.roche`, éclats gris.
- Ciel mauve et rose (`GEYSERS` d'`index.html`), montagnes sombres enneigées (`monteLoin`), panaches de vapeur (`fumeeLoin`),
  carte mauve et rose. Fiches « Nouveau ! » : geysers au 8-2, roches au 8-5.

  | Niveau | Nom | Décor (`decor`) | Objets posés |
  |---|---|---|---|
  | 8-1 | La Vallée Fumante | `fumante` : montagnes, fumées | élan 3, congère |
  | 8-2 | Le Grand Geyser | `grandgeyser` : un grand jet lointain | élan 2, geysers 2 |
  | 8-3 | Les Sources Chaudes | `sources` : bassins turquoise en escalier | élan 2, geysers 2, pont, sapin |
  | 8-4 | Les Rennes | `rennes` : deux rennes qui broutent | élan 2, geysers 2, boule, vent dans le dos |
  | 8-5 | Les Roches Noires | `rochesnoires` : rochers sombres | élan, geyser, roches 3 |
  | 8-6 | Les Chevaux des Neiges | `chevaux` : petits chevaux à crinière | élan 3, geysers 2, roches 2, sapin |
  | 8-7 | La Cascade d'Or | `cascadeor` : cascade dorée entre deux falaises | élan, geysers 2, roches 2, congère, vent de face |
  | 8-8 | Le Lac Bleu | `lacbleu` : lac d'eau chaude qui fume | élan 3, geysers 2, roches 2, pont, glace |
  | 8-9 | Les Cratères Endormis | `crateres` : cratères enneigés | élan 2, geysers 3, roches 2, phoque, sapin |
  | 8-10 | La Fête des Bains Chauds | `bains` : manchots au bain, lanternes | élan, geysers 3, roches 3, boule, vent dans le dos |

- Mesures (Médium) : le bon joueur prend tous les geysers et toutes les bosses d'élan posés, ne touche aucune roche ni obstacle
  et arrive partout (31,4 à 38,8 s, au plus 1,9 s de retard sur le parcours parfait pour 2 à 2,5 s de marge). Les joueurs avec
  0,1 / 0,2 s de retard au sol ratent la plupart des geysers (mauvais moment) et sont rattrapés partout (13 à 29 s). Peu de
  bosses d'élan sur certains niveaux (8-5, 8-7, 8-10 : une seule) : les geysers, posés d'abord, prennent leur place.

### Monde 9 : la Banquise des Empereurs, manchots luge et toboggans (0.43.0)

Demande du propriétaire (« Ok pour le monde 9 », maquette validée : « Ok développe et fais aussi dans la foulée le [monde] 10 »).
- **Même difficulté que les mondes 5 à 8** : chaque 9-i reprend le plan du 5-i, autre tirage (`GRAINES9`, choisi avec
  `graines-top` puis le bon joueur : 9-6 remplacé, le bon joueur y était 4,7 s derrière).
- **Manchots luge** (`m`, `MANCHOTS` du moteur, à partir du 9-2) : au fond d'un creux de descente (300 px de chaque côté), zone
  `[type, x début, x fin, t0]`. Une file de 3 manchots glisse sur le ventre d'un bord à l'autre, aller-retour en 4 s
  (`manchotsX`, sinus). **Premier obstacle qui bouge** : glisser sur eux au sol (à moins de 90 px de la file) : « Oups,
  pardon ! », vitesse × 0,5, une fois par file (`p.manchots`) ; ils s'écartent, « ! ». Placés comme les flaques (là où retombent
  les joueurs imparfaits, jamais le bon joueur ni le parcours parfait).
- **Toboggans des manchots** (`u`, `TOBOGGAN`, à partir du 9-5) : la descente d'une bosse, polie en rigole de glace bleue.
  Y retomber en glisse parfaite : vitesse × 1,12 (jusqu'à +300 au-dessus de la limite), « éclats bleus », puis au décollage
  suivant +450 vers le haut, « Wouhou ! » (`p.toboggan`). Placés comme les bosses d'élan (là où le bon joueur retombe en glisse
  parfaite, gardés s'il les prend), **avant** elles (sinon les bosses d'élan prenaient toutes les places). Le parcours parfait,
  que suivent Plume et la banquise, ne les prend pas toujours (9-5 : aucun des 3) : la banquise y est un peu moins rapide.
- Ciel turquoise et jaune pâle (`EMPEREURS` d'`index.html`), **soleil bas entouré de son halo** (deux faux soleils, dessiné à
  l'écran), manchots empereurs lointains (`empereurLoin`), carte turquoise et or. Fiches « Nouveau ! » : manchots au 9-2,
  toboggans au 9-5. Sons `Sound.manchots`, `Sound.toboggan`, `Sound.wouhou`.

  | Niveau | Nom | Décor (`decor`) | Objets posés |
  |---|---|---|---|
  | 9-1 | La Grande Colonie | `colonie9` : une très grande colonie | élan 3, geyser, roche, pont |
  | 9-2 | Les Manchots Luge | `luge` : une pente où des manchots glissent | élan 2, manchots 3 |
  | 9-3 | Le Halo du Soleil | `halo` : manchots qui regardent le soleil | élan 4, manchots 2, sapin, flaque |
  | 9-4 | Les Poussins en Duvet | `poussins` : poussins gris entre les grands | élan 3, manchots 2, boule, vent dans le dos |
  | 9-5 | Les Toboggans | `toboggans` : pentes avec une rigole bleue | toboggans 3, manchots |
  | 9-6 | La Mer Gelée | `mergelee` : mer gelée en grandes plaques | élan, toboggans 2, manchots 2, congère |
  | 9-7 | Les Pétrels des Neiges | `petrels` : oiseaux blancs qui planent | élan 2, toboggans 2, manchots 2, sapin, vent de face |
  | 9-8 | Les Falaises Bleues | `falaises` : falaises de glace bleue | toboggans 2, geyser, manchots 2, pont |
  | 9-9 | Les Crêtes de Vent | `cretes` : crêtes de neige sculptées | élan, toboggans 2, manchots 2, roche, phoque, vent dans le dos |
  | 9-10 | La Parade des Empereurs | `parade` : file d'empereurs, fanions | élan, toboggans 3, manchots 3, boule, glace |

### Monde 10 : la Route du Pôle, tout réuni sous les aurores (0.43.0)

Demandé avec le monde 9 (« fais aussi dans la foulée le [monde] 10, je testerai tout en même temps »), **sans maquette** : à
valider en jouant. Le dernier monde, **sans nouvel objet** : tous ceux des mondes 2 à 9 réunis, 4 à 10 par niveau ; même relief
et même marge que les mondes 5 à 9 (plans du 5-i, `GRAINES10` ; 10-6 et 10-9 remplacés, bon joueur 4,6 s et 2,3 s derrière).
Ciel de nuit bleue sous les aurores (`POLE`, aurores comme au monde 3), brouillard aux 10-7 et 10-9, carte bleu nuit et vert.
Le 10-10 finit au **pôle Nord** (poteau rayé, fanions, manchots qui fêtent, feux d'artifice doux).

| Niveau | Nom | Décor (`decor`) | Objets posés |
|---|---|---|---|
| 10-1 | Le Départ de l'Expédition | `expedition` : tentes, traîneau, fanions de piste | élan 3, glace, tremplin, flaques 2 |
| 10-2 | Les Grandes Aurores | `aurores10` : plaines blanches | élan 3, geyser, ponts 2, phoque |
| 10-3 | Les Plaques de Glace | `plaques` : mer gelée en plaques | élan 2, toboggan, boules 2, congère |
| 10-4 | Les Ours du Pôle | `ours10` : une ourse et son ourson | élan 2, geyser, sapins 2, roches 2 |
| 10-5 | La Station Polaire | `station` : bâtiments rouges, antenne | toboggans 2, manchots 2, pont, vent de face |
| 10-6 | Les Renards Bleus | `renards10` : renards polaires qui trottent | élan 2, geyser, toboggan, phoques 2, congère |
| 10-7 | Le Grand Silence | `silence` : une lanterne dans la plaine | élan 3, toboggan, roche, boule, manchots (une roche retirée : sur le parcours parfait) |
| 10-8 | Les Icebergs Géants | `icebergs10` : grands icebergs | élan, geysers 2, toboggan, ponts 2, sapin, vent dans le dos |
| 10-9 | Le Dernier Col | `col10` : montagnes sombres | élan, geyser, toboggans 2, manchots 2, roche, congère, vent de face |
| 10-10 | Le Pôle Nord | `pole` : poteau du pôle, fanions, fête | geysers 2, toboggans 2, manchots 2, roche, pont, phoque, boule |

- Mesures des mondes 9 et 10 (Médium) : le bon joueur prend tous les geysers, toboggans et bosses d'élan posés, ne touche aucun
  obstacle et arrive partout (31,8 à 37,7 s, au plus 2 s de retard sur le parcours parfait au 9-8, pour 2,1 s de marge). Les
  joueurs avec 0,1 / 0,2 s de retard au sol sont rattrapés partout (10 à 32 s), comme aux mondes 5 à 8.
- Les identifiants à deux chiffres (« 10-3 ») : le constructeur et `eventail.mjs` acceptent `\d+-\d+` (avant : un seul chiffre,
  le défi de Plume n'aurait pas été calculé au monde 10).

### Arrivée dans l'igloo (0.29.0)

Retour du propriétaire : « on a l'impression qu'il glisse à côté, pas dedans », puis, sur un premier essai (porte
plus petite que lui, couché, caché derrière le mur du tunnel) : « tu vois bien que le pingouin est derrière la porte ».
L'igloo (`IGLOO_DX` 650 après le drapeau) est dessiné à l'échelle du pingouin (`grossir`) et a un **tunnel d'entrée
face à Pingo**, porte plus haute que lui debout (`PORTE_DX`, `PORTE_L`, `PORTE_H`). Pingo ralentit et **s'arrête
devant l'ouverture**, se redresse (0,25 s), rapetisse et s'efface dans le noir de la porte (0,45 s, dessiné devant
l'igloo), puis la porte et la fenêtre ronde s'allument (jaune, en 0,35 s), de la fumée sort ; « Bravo ! » arrive 0,9 s
après (au plus 5 s après l'arrivée).

### Tutoriel guidé du 1-1 et Plume, la monitrice de glisse (08/12)

Demande du propriétaire : un tutoriel « comme Mélo Pop » (kit `Tutoriel` : main, projecteur, bulle) et un
pingouin exemple qu'on comprend. **Jamais de mot de spiritisme** (ni dans le jeu, ni dans les `.md`) : le
pingouin exemple s'appelle **Plume, ta monitrice de glisse** (écharpe bleue, sifflet jaune ; au féminin depuis le
10/12, à la demande du propriétaire).

- **Tutoriel** (`tuto` dans `index.html`, 1-1 seulement : `EXTRAS` › `tuto`, et le 1-1 n'a **pas de banquise**,
  `sansBanquise`). **À chaque départ du 1-1** (carte, « Rejouer », « Réessayer » ; 0.26.0, demande du
  propriétaire), une fenêtre propose **« Voir le tuto »** ou **« Passer le tuto »** (`#tuto-choix`, `jouerNiveau`,
  `choisirTuto`) : tant que le tutoriel n'a jamais été fini (`save.vus.tuto`), « Voir le tuto » est entouré
  (« Conseillé la première fois »), ensuite « Revoir les gestes ». Passer : le 1-1 part tout de suite avec Plume et
  ses bandes bleues (statistique `tutorial_skip`). « Revoir le tutoriel » (fiche « Comment jouer ») lance le
  tutoriel directement, sans la fenêtre. Le joueur fait lui-même chaque geste. **Chaque étape arrête le jeu**
  (0.27.0, demande du propriétaire : « les écrans du tuto vont trop vite » ; avant, le jeu ralentissait à ×0,18 et
  repartait seul) : pastille « ⏸ Le jeu t'attend », bulle en haut, et une **main dessinée** (`MAIN_SVG`,
  `mainTuto`, `#tuto-main`, dans le calque du kit) mime le geste en boucle au milieu de l'écran, avec une étiquette
  jaune. Le jeu repart quand le joueur fait le geste ; quand il n'y a rien à faire, bouton « Compris ! ».
  La main (validée sur maquettes) reprend les proportions de l'icône « pointer » de Lucide, comparée aussi à
  Tabler et Font Awesome : doigts de même largeur, doigts repliés presque aussi hauts que l'index (qui ne les
  dépasse que d'une largeur de doigt), pouce de la largeur d'un doigt en biais, bord droit droit jusqu'aux trois
  quarts puis arrondi serré. Écartés : un index long avec des doigts repliés minuscules et un petit pouce ; le
  rond blanc du kit (celui de Mélo Pop), le propriétaire voulait une vraie main.

  | Étape | Moment (jeu arrêté) | Bulle | Main | Pour repartir |
  |---|---|---|---|---|
  | `depart` | départ, projecteur sur Pingo | « Pingo glisse tout seul. Ton doigt sert à aller plus vite. » | — | « C'est parti ! » |
  | `appuie` | une descente | « Une descente ! Appuie et garde le doigt : Pingo se couche et accélère. » | se pose et reste appuyée, rond bleu (« Appuie et garde ») | poser le doigt |
  | `lache` | le début de la montée, doigt posé | « Une montée : lâche ! Pingo garde son élan pour monter. » | se lève, flèche ↑ (« Lâche ») | lever le doigt |
  | (`lacheInfo`) | même moment, doigt déjà levé | « Dans les montées, doigt levé : Pingo garde son élan pour monter. » | levée | « Compris ! » |
  | `envol` (étape `sommet`) | le premier envol, doigt levé | « Doigt levé au sommet : Pingo s'envole ! Retombe dans une descente : glisse parfaite ! » | levée (« Doigt levé ») | « Compris ! » (toucher l'écran ferait piquer) |
  | `pique` | vol qui retomberait à plat ou en montée | « Trop loin ? Appuie en l'air : Pingo pique vers la neige. » | appuie, flèche ↘ (« Appuie en l'air ») | poser le doigt |
  | (`piqueInfo`) | aucun vol trop long après 3 atterrissages ou 8 s | « En l'air, si Pingo va trop loin : appuie, il pique vers la neige. » | appuie | « Compris ! » |
  | `fin` | posé, Plume arrive 260 px devant | « Je suis Plume, ta monitrice de glisse… » | — | « D'accord ! » |

  Pause : les bulles se cachent et reviennent à la reprise. Quitter ou perdre : tutoriel abandonné (pas
  marqué vu). Arriver à l'igloo : tutoriel marqué vu, même s'il restait des étapes. Statistiques
  `tutorial_start`, `tutorial_done`, `tutorial_skip`. Sans le kit (fichier ouvert directement), pas de tutoriel.
- **Plume** (`plume`, niveaux avec `niveau.f` : `plan.moniteur`, 1-1 à 1-3 et niveau test). Le
  constructeur enregistre les appuis du pingouin parfait dans `niveau.f` ; Plume les rejoue au pas exact du
  moteur (1/240 s), donc sa trajectoire est exactement la glisse parfaite. **Elle attend le joueur** : plus de
  300 px devant, elle ralentit (jusqu'à ×0,12, même trajectoire rejouée plus lentement) ; derrière, elle
  accélère (×1,6). Prénom au-dessus d'elle, cercle bleu qui pulse quand elle appuie ; hors de l'écran :
  seulement « Plume +N m ▶ » au bord droit, sous la barre du haut ; derrière : « ◀ Plume −N m », même hauteur.
  Historique d'une petite Plume dessinée au bord : à sa vraie hauteur (enfoncée dans la bosse), posée sur la neige
  du bord (« plaquée »), à sa hauteur au-dessus de sa neige (sauts de plus de 100 px : « n'importe quoi »), puis à
  hauteur fixe avec un petit bond (0.19.0 : « collée en haut de l'écran », elle semblait « péter un plomb ») ;
  retirée en 0.24.0, il ne reste que le texte. Elle disparaît à l'arrivée. Au 1-1, elle n'arrive qu'à la fin du tutoriel
  (`placerPlume` rejoue son parcours jusqu'un peu devant le joueur) ; sinon message « Fais comme Plume ! ».
- **Bandes bleues sur la neige** (mêmes niveaux) : **le parcours idéal**, là où Plume appuie au sol,
  calculées au départ en rejouant son parcours (`plume.bandes`, un trou de moins de 60 px ne coupe pas une
  bande). Bleu : on reste appuyé **toute la bande** ; rien : on lâche. Essai du 10/12 (0.13.3) : bandes sur
  toutes les descentes du terrain ; retiré (0.14.0), le propriétaire veut que les bandes montrent le parcours
  idéal. Pour que ce soit vrai, **Plume fait le geste enseigné au sol**
  (robot `parfait` avec `geste: true` : au sol elle appuie dans toute la descente et lâche ailleurs, elle ne
  choisit qu'en l'air). Avant (09/12), le pingouin parfait n'appuyait qu'au hasard dans les descentes (à
  vitesse maximale, appuyer ou non n'y change presque rien) : bandes très courtes, jugées fausses par le
  propriétaire. Mesure du parcours avec `geste` : aussi rapide (1-1 14,2 s contre 14,0 ; 1-2 18,5 contre
  18,8 ; 1-3 22,9 contre 23,5), 14 à 18 glisses parfaites ; les poissons suivent ses vols.
- **En l'air, Plume pique au plus une fois par vol** (`geste`, 09/12) : un seul appui d'au moins 0,2 s (plus
  court, ce serait un salto), lâché avant d'être à 50 px de la neige. Pendant le piqué : **traînée bleue**
  derrière elle et « Pique ! » à la place de son prénom (`plume.trace`). Raison : le propriétaire appuyait sur
  toutes les bandes sans rattraper Plume ; vérifié par simulation, même physique (mêmes appuis = même
  trajectoire au millième près), mais Plume gagnait sa vitesse en l'air avec ~30 petits piqués invisibles :
  qui suivait seulement les bandes faisait « Boum » dès le premier vol (1-1 en 55 s contre 14 s). Mesuré
  avec un seul piqué par vol : aussi rapide, 1-1 16,0 s, 1-2 19,4 s, 1-3 24,3 s, 11 à 17 piqués, 14 à 23
  glisses parfaites, aucun « Boum » (faisceau de 160).
- **Erreurs moins chères** (`INDULGENCE` du moteur, `Pingo.INDULGENCE`, 10/12, niveaux seulement ; le sans
  fin et le terrain d'essai gardent l'ancien réglage) : glisse parfaite **à 41° près** (au lieu de 28°),
  après un « dur » ou un « Boum » on garde **au moins 70 %** de la vitesse, vitesse minimale au sol **600**
  (au lieu de 230). Raison : un joueur qui piquait un peu en retard retombait en « dur », rampait à 230 et
  ne rattrapait jamais Plume. Mesuré avec des joueurs simulés qui imitent Plume en piquant 0,1 / 0,2 s en
  retard : 1-1 15,8 / 16,9 s pour Plume 14,7 (avant : 28 / 30 s pour 16) ; 1-2 28 s pour 18,5 (avant : 32
  à 40) ; 1-3 34 à 37 s pour 22,8 (avant : ils tombaient à l'eau).
- **Départ doux** (1-1 à 1-3, `vDepart: 150` et `parcours.plateau: 450`, avant `vagues.plateau`) : Pingo et Plume partent ensemble
  d'un plateau en haut de la première colline, lentement ; la descente commence vers 1,6 s (avant : 0,2 s).
  `niveau.vDepart` (moteur) : vitesse de départ, 380 par défaut.
- Un repère d'atterrissage en l'air a été essayé (0.13.0) puis retiré (0.13.1) : il faisait croire qu'il
  fallait retomber précisément à cet endroit.
- **Banquise** : elle arrive au 1-2, avec sa fiche « Nouveau ! » (`NOUVEAUX.banquise`).
- **Défi de Plume** (à partir du 1-4, `niveau.d`, 10/12, idée du propriétaire : « elle est notre prof sur les
  3 premiers niveaux, après elle nous défie ») : fiche « Plume te défie ! » au 1-4 (`NOUVEAUX.defi` ; le
  poisson d'or passe au 1-5). Plume ne t'attend plus : elle rejoue en temps réel le parcours d'un joueur
  simulé, sans bandes bleues ; derrière, hors de l'écran : « ◀ Plume −N m » ; à son arrivée : « Plume est
  déjà à l'igloo ! ». **Étoiles du défi** : 1 à l'arrivée, +1 avec 30 % des poissons, +1 en arrivant avant
  Plume (`Pingo.etoiles(score, total, defi)`) ; dans le bandeau, la 2ᵉ petite étoile s'allume tant qu'on est
  devant elle. « Bravo ! » : ton temps et celui de Plume.
  **Monde 1 (relief « parcours », 12/12)** : elle rejoue le parcours parfait sans « Boum », **plus lentement**
  (`plan.defi` → `niveau.dv`). 0.24.0 : × 0,86 → × 0,92, battue trop facilement dès le 1-4. 0.25.0 (Médium) :
  × 0,92 au 1-4 jusqu'à × 0,98 au 1-10, soit 36 à 39 s, contre 35 à 40 s pour le bon joueur : elle nous suit de près. Retour du propriétaire : à pleine vitesse, elle « fait n'importe quoi » et elle est impossible à
  rattraper. Le robot `bon` ne convient pas : enregistré par tranches de 1/60 s, il cogne (1-4 : 45 s, 6 « Boum »).
  **De plus en plus forte** (autres mondes, constructeur) : on essaie, à partir du profil du monde, le robot `bon` (monde 1),
  puis les profils `moyen` (monde 2), `joueur` (monde 3) et `expert`, et on garde le premier qui arrive au
  bout en au plus le temps de référence de la banquise + la moitié de la marge (sinon, échapper à la
  banquise suffirait presque à battre Plume). Si aucun n'y arrive, elle rejoue le parcours de référence que
  suit la banquise (2-8, 3-3 à 3-9 : les robots y sont trop lents). Mesure du 10/12 : monde 1 robot `bon`,
  18,6 à 27,3 s ; monde 2 `moyen` à `expert`, 20,2 à 30,4 s ; monde 3 `expert` ou référence, 26,0 à 32,8 s
  (détail dans la sortie de `npm run construire`).
- **Difficulté** (0.25.0, choix B du propriétaire : « débutant, médium, expert, où battre Plume devient de plus en
  plus dur ») : choisie au premier « Aventure » (fenêtre `#difficulte`, Médium présélectionné), modifiable depuis
  l'accueil (« Difficulté : … »), `save.difficulte`. `DIFFICULTES` dans `index.html`, appliquée au démarrage du
  niveau par `avecDifficulte(n)` (aventure seulement) : vitesse de Plume en défi (`dv` × 0,91 / × 1 / × 1,06, au plus
  1) et marge de la banquise (× 1,5 / × 1 / × 0,75). La physique ne change pas (Plume et la banquise rejouent des
  appuis : une physique différente les ferait diverger). Mesures (`eventail`) : en Médium, les joueurs avec 0,1 /
  0,2 s de retard au sol arrivent au 1-4 mais sont rattrapés aux 1-2, 1-8, 1-10 ; marge × 1,5 ou × 2 ne suffit pas à
  les sauver aux 1-6 et 1-10 (il faudrait adoucir la montée, `gardeMontee`, écarté pour la raison ci-dessus).
- `__pingo.plume` (`defi`, `tFin` : son temps d'arrivée), `__pingo.tuto` (étape en cours, ou `null`), `__pingo.tutoArret` (bulle de l'arrêt en cours, ou `false`) pour les tests.

### Course (essai, terrain d'essai › « Jouer la course »)

Plan `course` (vagues comme au 1-1, ~1 080 m, sans banquise). Le constructeur enregistre 4 concurrents
(`niveau.c`, `{ nom, e }`) : **Pipo** (robot `bon`, ~24 s), **Lulu** (`expert` profil `moyen`, ~17 s),
**Gaston** (`joueur`, ~14 s), **Neige** (`expert`, ~15 s). En jeu (`course` dans `index.html`), ils sont
rejoués en temps réel (pas d'attente, contrairement à Plume monitrice) ; leur temps d'arrivée est calculé au départ
pour le classement final. Rang en direct (« 2ᵉ / 5 ») ; écran d'arrivée : place et classement.
**Vue de côté** (choisie par le propriétaire) : chaque concurrent glisse sur une copie des collines décalée
vers le haut (comme des pistes parallèles derrière), plus pâle, écharpe de couleur et prénom ; hors de
l'écran : prénom et écart en mètres au bord. Une vue de derrière en perspective a été essayée (0.11.0) puis
retirée (0.12.0) : on y lisait mal la forme des bosses.
Idée du propriétaire (08/12) ; voir aussi `docs/idees.md`.

### Bosses progressives (`plan.progressif`) : modèle du 02/12, remplacé par les vagues

Départ en haut d'une petite bosse, `petites.nombre` petites bosses rondes (on glisse par-dessus, on prend de
la vitesse), puis des bosses **régulières asymétriques** : montée courte (`montee`), **longue descente**
(`descente`). On décolle au sommet, on vole, on retombe dans la longue descente en glisse parfaite, on
reprend de la vitesse. Hauteur, montée, descente [début, fin] grandissent un peu au fil du niveau, et
`vmax` est [début, fin] : la vitesse maximale monte, **les sauts vont de plus en plus loin** (pas de plus
en plus haut). Mesuré avec le geste enseigné (robot `bon`) : ~1 vol par bosse, ~90 % de glisses
parfaites, aucun « Boum ». Plus la vitesse est grande, plus la descente doit être longue (1 100 → d 1 200 ;
2 000 → d 1 500). **La banquise suit le joueur qui fait le geste enseigné** (pas le pingouin parfait) :
si tu fais le geste, tu finis. (Plus utilisé : jugé « nul » par le propriétaire, montée courte et longue descente qui cassent le rythme.)

Pourquoi pas des bosses symétriques : un vol qui part d'un sommet retombe alors dans la **montée** de la
bosse suivante (« Boum » une bosse sur deux), quelle que soit la hauteur.

### Bosses régulières (`plan.regulier` : { haut, demi, pente })

Collines identiques (± `variation`), rondes (sinusoïde, montée = descente = `demi`, sans plateau : un plateau
fait faire un petit bond au bord, puis un atterrissage raté), chaque sommet `pente` plus bas que le précédent.
Réglage trouvé en faisant jouer le pingouin parfait sur des collines identiques : hauteur 280, demi 850,
vitesse 1 700, pente 60 → il vole d'une bosse à l'autre et retombe en glisse parfaite à presque chaque bosse.
**Le geste** (celui du pingouin parfait) : décoller dans la montée (vers 80 % de la bosse), **piquer** en
l'air par-dessus le sommet suivant, **lâcher juste avant de toucher** pour arriver dans l'axe de la pente,
retomber dans la descente (pas au fond du creux, trop plat : pas de glisse parfaite), appuyer dans le
creux, lâcher dans la montée. Bulles d'aide et robot `bon` : en l'air, piquer si l'atterrissage prévu est
à plat ou dans une montée (pente > −0,15), lâcher à moins de 70 du sol. Poissons placés le long des vols
du pingouin parfait. Le pingouin parfait de ces niveaux pique en l'air (`auSol: false`).

### Plans (`outils/plans-niveaux.mjs`)

| | Bosses | Sauts | Crevasses | Banquise |
|---|---|---|---|---|
| 1-1 → 1-10 | **parcours** réguliers (voir plus haut), 2 400 → 3 500 m, vitesse [1 500, 1 700] → [1 800, 2 000] | par-dessus 3 à 4 bosses dans les descentes | non | aucune au 1-1 (tutoriel) ; 6 → 4,5 s (après le geste enseigné) |
| 2-1 → 2-10 | **parcours** réguliers avec de grandes descentes (voir plus haut), 3 000 → 3 700 m, vitesse [1 900, 2 050] → [2 000, 2 150] | par-dessus 4 à 5 bosses dans les grandes descentes | non | 6,4 → 3,5 s (après Plume) |
| 3-1 → 3-10 | **parcours** réguliers avec de grandes descentes, un peu plus grands (voir « Monde 3 »), ~3 300 → 3 900 m, vitesse [2 050, 2 200] → [2 150, 2 300] | par-dessus 4 à 5 bosses | non (flaques d'eau, rafales) | 5 → 4 s (après Plume) |
| 4-1 → 4-10 | **parcours** comme au monde 3, un peu plus grands (voir « Monde 4 »), ~3 500 → 4 100 m, vitesse [2 150, 2 300] → [2 250, 2 400] | par-dessus 4 à 5 bosses | non (bosses d'élan, grandes flaques, rafales) | 3 → 2,5 s (après Plume, qui prend les bosses d'élan) |
| 5-1 → 5-10 | **parcours** comme au monde 4, un peu plus grands (voir « Monde 5 »), ~3 650 → 4 250 m, vitesse [2 250, 2 400] → [2 350, 2 500] | par-dessus 4 à 5 bosses | non (ponts de neige fragiles, phoques, bosses d'élan) | 2,5 → 2 s (après Plume) |
| 6-1 → 6-10 | **parcours** identiques au monde 5 (voir « Monde 6 »), autres tirages | par-dessus 4 à 5 bosses | non (brouillard, boules de neige, ponts, phoques, bosses d'élan) | 2,5 → 2 s (après Plume) |
| 7-1 → 7-10 | **parcours** identiques au monde 5 (voir « Monde 7 »), autres tirages | par-dessus 4 à 5 bosses | non (sapins enneigés, congères, et les obstacles d'avant) | 2,5 → 2 s (après Plume) |
| 8-1 → 8-10 | **parcours** identiques au monde 5 (voir « Monde 8 »), autres tirages | par-dessus 4 à 5 bosses | non (geysers, roches noires, et les obstacles d'avant) | 2,5 → 2 s (après Plume, qui prend les geysers) |
| 9-1 → 9-10 | **parcours** identiques au monde 5 (voir « Monde 9 »), autres tirages | par-dessus 4 à 5 bosses | non (manchots luge, toboggans, et les obstacles d'avant) | 2,5 → 2 s (après Plume) |
| 10-1 → 10-10 | **parcours** identiques au monde 5 (voir « Monde 10 »), autres tirages | par-dessus 4 à 5 bosses | non (tous les objets des mondes 2 à 9) | 2,5 → 2 s (après Plume) |

Aides et fiches (`EXTRAS` du moteur) : tutoriel guidé et pas de banquise au 1-1, banquise au 1-2,
poisson bleu au 1-3 (les bulles « Appuie ! / Lâche ! » du 1-2 et « Touche : salto ! » du 1-3 sont retirées
depuis le 12/12, à la demande du propriétaire), défi de Plume au 1-4, poisson d'or au 1-5, grandes descentes et plaque de glace au 2-1, tremplin de glace au 2-4, poudreuse au 2-6 (0.31.0 ; plus de crevasse au monde 2 depuis 0.28.0), flaques d'eau au 3-2, vent dans le dos au 3-4, vent de face au 3-6 (0.33.0), bosses d'élan au 4-1, grandes flaques au 4-2 (0.34.0), ponts de neige au 5-2, phoques au 5-5 (0.35.0), brouillard au 6-2, boules de neige au 6-5 (0.37.0), sapins enneigés au 7-2, congères au 7-5 (0.39.0), geysers au 8-2, roches noires au 8-5 (0.41.0), manchots luge au 9-2, toboggans au 9-5 (0.43.0). **Étoiles** : 1 à l'arrivée, 2 avec 30 % de la valeur des poissons, 3
avec 60 % (`SEUILS`) ; à partir du 1-4, la 3ᵉ s'obtient en arrivant avant Plume (voir « Défi de Plume »). Déblocage : le niveau suivant quand le précédent est fini ; un monde quand le 10
du précédent est fini.

### Vérification des niveaux (`outils/verifier-niveaux.mjs`, lancée par `npm test`)

Parcours parfait au bout en 12 à 75 s ; Plume sans « Boum » au 1-1 et sur les niveaux « parcours » ; Plume monitrice au 1-1 à 1-3, défi de
Plume qui arrive au bout à partir du 1-4 ; aucune pente au-dessus de 1,1 ; le robot
`bon` (règles simples, ce que disent les bulles) finit les 5 premiers niveaux, sans « Boum » au 1-1 ; à
partir du 1-2, ne rien faire ne suffit pas ; au moins 20 poissons ; sans fin : au plus 2 « Boum » du
débutant (qui ne pique jamais) sur les 300 premiers mètres, sans y être rattrapé (aucun avant 0.40.0, avec l'ancien relief). Repère : le robot `bon` finit presque tout le monde 1, le début
du monde 2 (tout le monde 2 depuis 0.28.0), tout le monde 3 depuis 0.33.0 (relief « parcours », plus de crevasses), tout le monde 4 et les mondes 5 à 10.

### Interface (`index.html`)

- `ecran` : `accueil`, `carte` (démonstration sans fonte en arrière-plan), `jeu`, `pause`, `fin`.
- **Caméra dézoomée** : environ 1 150 px du monde en largeur sur téléphone (`baseScale`), pingouin à
  25 % de la largeur, sol vers 70 % de la hauteur ; pingouin et poissons dessinés un peu plus gros
  (`grossir`). Quand le bord de la banquise est à moins d'une demi-largeur d'écran, le pingouin avance
  jusqu'à 50 % pour qu'on le voie.
- Jauge « Banquise » : en aventure, le retard sur le parcours parfait rapporté à la marge.
- **Peu de texte** (12/12, demande du propriétaire) : dans l'aventure, à partir du 1-3, seuls « Glisse
  parfaite ! » et « Boum ! » s'affichent pendant la glisse (`peuDeTexte`, `TEXTES_GARDES` ; plus de « Poisson
  bleu ! », « Salto ! », « Haut vol ! », « Plouf ! », « Plume est déjà à l'igloo ! »…). Restent :
  fiches « Nouveau ! », prénom de Plume et « Plume +N m » au bord, « +3 » des poissons, « Niveau 1-3 » au départ
  (remis le 12/12). 1-1 et 1-2 : tous les textes.
- **Numéro de version à l'accueil** (« Version 0.43.0 », en bas à gauche de l'écran, lu dans `jeu.json` par le kit), pour que le
  propriétaire sache quelle version il joue.
- « Bravo ! » : poissons, temps du joueur et temps du parcours parfait.
- **Banquise dessinée** : mer à niveau lissé, falaise de glace au bord déchiqueté, strates, corniche et
  stalactites, fissures sur la neige devant le bord, blocs qui tombent à l'eau ; le pingouin y tombe.
- Pause : bouton en haut à droite, Échap ou P, et automatiquement quand l'appli passe en arrière-plan.
- Objet de test : `window.__pingo` (`p`, `g` la partie du moteur, `state` : `menu`, `play`, `pause`,
  `over`, `win` ; `ecran`, `fish`, `save`).

### Terrain d'essai (lien sur l'accueil)

Pour régler le relief en jouant, sans refaire tous les niveaux : curseurs hauteur des bosses, longueur
des montées, longueur des descentes, vitesse maximale, part de tremplins (± 10 % d'une bosse à l'autre),
préréglages `ESSAIS` (actuel, rapproché, montagnes russes). Sans fin et sans banquise ; le bandeau
compte les glisses parfaites (✨) et les « Boum » (💥) ; la pause rouvre les réglages avec un bilan.
Réglages gardés dans `save.essai`. La fiche affiche une ligne « Valeurs : … » que le propriétaire
recopie : on reprend ensuite ces valeurs dans `outils/plans-niveaux.mjs`, puis `npm run construire`.
Moteur : `Pingo.essai(réglages)` donne l'option `essai` de `creerPartie`.

### Constructeur de bosses (terrain d'essai)

Le propriétaire dessine les premières bosses au doigt : profil (hauteurs dessinées ×4 environ) avec des
poignées (départ : hauteur ; sommets : position = montée, hauteur ; creux : position = descente,
profondeur), hauteurs écrites sur chaque point et graduations tous les 100, hauteur et plateau du
sommet choisi au curseur, vitesse maximale, + / − bosse. « Jouer ces bosses » : le tracé
répété 3 fois, sans banquise (`niveau.sansBanquise`), le pingouin part du plateau de la bosse de départ ;
la pause ramène à l'éditeur avec le bilan. Tracé gardé dans `save.editeur` ; la ligne « Valeurs : … »
(vitesse ; départ h p d c ; puis pour chaque bosse m h p d c) est à reprendre dans
`outils/plans-niveaux.mjs`. Moteur : `EDITEUR` (tracé par défaut), `pointsEditeur`, `niveauEditeur`.

### Niveau test (terrain d'essai)

Plan `test` d'`outils/plans-niveaux.mjs` : les 10 bosses du dessin validé le 08/12 (`vagues.points`), vitesse
[1 400, 1 700], banquise 6 s après le geste enseigné. Jouable depuis le
terrain d'essai, curseur « Retard de la banquise » ; il ne compte pas dans l'aventure.

### Sauvegarde (`pingo.v1`, `Kit.creerSauvegarde`)

`uid`, `stats` (statistiques), `essai` (réglages du terrain d'essai), `editeur` (bosses dessinées), `margeTest` (retard de la banquise du niveau test), `best` (record sans fin, repris de l'ancienne clé `pingo.best`, qui est
encore écrite), `bestBalises` (record de balises du sans fin, 0.38.0), `son`, `niveaux` (`{ "1-1": 3 }`, meilleures étoiles), `vus` (aides et fiches déjà
montrées ; `vus.tuto` : tutoriel guidé fini). Sans le kit (`index.html` ouvert directement), une version minimale fait la même chose.

## Règles du jeu

- **Appui long** : plonger dans les descentes pour prendre de la vitesse.
- **Relâcher** : se laisser décoller en haut des bosses.
- **Toucher en l'air** : piquer vers la neige. Plus de salto au doigt (12/12 : ils partaient « tout seuls » quand on
  voulait piquer, une touche de moins de 0,17 s) ; **salto de joie** automatique, pour le spectacle, **en l'air** :
  **à l'apogée** (0.25.0, demande du propriétaire : en fin de vol, il gênait le piqué) d'un **grand saut** seulement
  (plus de 1 250 px au-dessus de la neige au sommet, `SALTO_HAUT`, 0.25.1 : « pas tout le temps » ; le bon joueur vole à 500-1 100 px
  presque à chaque bosse au monde 1, au-delà de 1 250 px c'est 1 à 3 sauts par niveau ; au monde 2, surtout dans les grandes descentes : seuil à confirmer par le propriétaire après essai), sans appuyer, s'il reste assez de temps avant l'atterrissage, il fait
  un tour complet en 0,5 s **centré sur le sommet** (0.28.0 : avant, il commençait au sommet et se faisait en redescendant ; le sommet est
  prévu pendant la montée, dans vy / G secondes ; lent au début et à la fin, tête en bas pile au plus haut)
  (`majSaltoJoie`, `g.atterrissagePrevu().t` ; un par vol ; dessin seulement, la physique ne change pas ; pas avec
  `prefers-reduced-motion`). En 0.24.0, il le faisait à la fin du vol. En 0.23.0, il le faisait après
  l'atterrissage, au sol : refusé par le propriétaire (« les saltos doivent se faire en l'air, pas par terre »).
- **Poissons** : jaunes ×1, bleus ×3, dorés ×5 (tout là-haut) ; la fonte recule.
- Sans fin : jusqu'à ce que la banquise rattrape le pingouin ; chaque balise passée la fait reculer ; record en mètres et en balises.
- Aventure : arriver à l'igloo avant que la banquise (qui suit le parcours parfait) ne rattrape le
  pingouin ; étoiles selon les poissons.

## État d'avancement

- Accueil (Aventure, Sans fin, comment jouer, son, statistiques), carte des 10 mondes, 100 niveaux avec
  leur parcours parfait, tremplins, étoiles, fiches « Nouveau ! », pause, écrans de fin.
- Kit : sauvegarde et statistiques (`session_start`, `run_*` en sans fin, `level_*` en aventure).
- Une seule pub : la vidéo récompensée « Repartir de la balise » du sans fin. Pas encore de bannières, d'interstitielles, de boutique, de vibrations, de musique, ni de réglages complets (seulement le son).
- Les seuils d'étoiles (30 % / 60 %) sont à confirmer avec de vrais joueurs : les robots ne visent pas
  les poissons et font souvent une seule étoile.

## Pour en faire un jeu (pistes)

1. Faire tester l'aventure sur téléphone : marges (difficulté), seuils d'étoiles, aides du 1-1, zoom.
   Plume, la monitrice, et le tutoriel guidé existent pour 1-1 à 1-3, puis son défi ; peut-être le jeu en paysage (on verrait bien plus loin
   devant). Idée du propriétaire : un **mode course** contre d'autres pingouins (voir `docs/idees.md`).
2. Kit : `Sound` pour les réglages son et vibrations, `Ecrans`, réglages complets (« Revoir le tutoriel »
   est pour l'instant dans « Comment jouer »).
3. Monétisation proposée, à valider : bannière sur l'accueil, la carte et les écrans de fin seulement ;
   interstitielle après une partie sur 3 (règles du kit) ; vidéo récompensée « repartir d'où je suis
   tombé » une fois par partie ; boutique : « Sans pub », écharpes et bonnets (cosmétiques), lots de
   « poissons d'or » (à définir : le turbo a été retiré).
4. Nouveaux mondes avec une mécanique chacun (tremplins de glace, crevasses, vent, phoques à éviter) ;
   missions (« fais 3 saltos »), cadeau du jour, pingouins à débloquer.
5. Retirer la police externe (ou l'embarquer) pour jouer hors ligne ; manifeste et icônes.
