# Mélo Pop : notes pour Claude Code

Jeu de type « match-3 » sur le thème de la musique : on échange deux notes voisines pour aligner au
moins 3 notes de la même couleur. Lis d'abord le `CLAUDE.md` de la racine (stack, kit, monétisation,
conventions). Mélo Pop est le jeu d'où le kit a été extrait : c'est la référence des conventions.

- Identité et monétisation : `jeu.json` (id `melopop`, appId `fr.smob.melopop`).
- Présentation pour les joueurs et les stores : `README.md`.

## Commandes

Depuis `jeux/melopop/` :

```bash
npm run build      # installe le kit dans www/kit/ (copie générée, non versionnée) : à relancer après toute modification du kit
npm run serve      # build, puis http://localhost:8080
npm test           # build, puis les tests de bout en bout (tests/e2e.mjs, ~1 min)
node tests/e2e.mjs boutique   # seulement les tests dont le nom contient « boutique »
npm run add:android | add:ios | android | ios | sync | assets   # appli native (voir docs/publication.md)
```

`www/` ne marche pas sans `npm run build` : `www/kit/` n'est pas versionné.

## Architecture

```
jeu.json                 id, nom, version, identifiants AdMob, RevenueCat, catalogue de la boutique
capacitor.config.json    appId, webDir = www
www/index.html           écrans (kit-ecran) : loading, home, map, game, help, shop
www/style.css            styles propres au jeu (notes, plateau, carte, HUD) ; thème du kit dans :root
www/privacy.html         politique de confidentialité (modèle, à compléter avant publication)
www/js/game.js           moteur match-3, tutoriel, écrans, et branchement du kit
www/js/levels.js         60 niveaux en 6 mondes
www/js/fx.js             décor animé et particules (canvas)
www/js/sons.js           sons propres au jeu (swap, match, special, boom), ajoutés au Sound du kit
www/kit/                 GÉNÉRÉ par npm run build (kit/ de la racine + jeu.js) : ne jamais modifier
tests/e2e.mjs            14 tests de bout en bout (Playwright), dont les statistiques (requêtes interceptées)
assets/                  sources de l'icône et de l'écran de démarrage
```

Ce qui vient du kit (`game.js`, en haut) : sauvegarde (`creerSauvegarde`), vies (`creerVies`), bonus
(`creerInventaire`), cadeau du jour (`creerCadeau`), fenêtres (`modal = fenetre`), écrans
(`Ecrans`, bannière permise seulement sur `map`), boutique (`Boutique`, illustrations `SHOP_ART`),
réglages (`ouvrirReglages`), rappels (`proposerRappels`, `rappelsStandard`), tutoriel (`Tutoriel` :
projecteur, main, bulle), pubs (`Ads`), achats (`Store`), icônes (`ICONS`).

## Règles du jeu

- Plateau 8 × 8, 4 à 6 couleurs selon le niveau. Échanger deux notes voisines (glisser, ou toucher
  l'une puis l'autre) ; un échange qui n'aligne rien est annulé.
- **Tuiles spéciales** : 4 alignées → note rayée (efface une rangée ou une colonne selon le sens) ;
  L ou T → bombe (carré 3 × 3) ; 5 alignées → étoile (efface une couleur). Combinaisons entre spéciales.
- **60 niveaux** en 6 mondes (Prélude, Allegro, Andante, Scherzo, Nocturne, Grand Final), 3 types
  d'objectifs : score, récolte de notes, notes gelées (1 ou 2 couches de glace). Coups limités, pas de chrono.
- **Notes gelées** (`t.gel` sur la tuile, posées depuis `level.ice` dans `startLevel`) : une note gelée ne
  s'échange pas (`trySwap` la refuse, `findMove`, le mélange et l'indice l'ignorent), mais elle tombe avec
  le plateau pour ne pas laisser de trou. Un alignement qui la contient, ou une tuile spéciale qui la
  touche, lui retire une couche (`degeler`) sans l'effacer ; à 0 elle redevient une note normale. Pas de
  tuile spéciale créée sur une note gelée. Dispositions clairsemées dans `levels.js` (`PATTERNS`, 6 à 12
  notes, `DEEP` pour la glace épaisse), vérifiées par un robot (`__melopop.coupRobot`, `rapide`).
- Étoiles : 1 à l'objectif, 2 à ×1,5, 3 à ×2,2. Les coups restants deviennent des points (finale) : jusqu'à 8 d'entre eux se changent en notes rayées qui sautent **toutes ensemble** (une seule vague, ~3,5 s ; avant, une par une : jusqu'à 11 s), et chacun rapporte au moins 570 points ; au-delà de 8, 300 points par coup.
- Fin des coups : +3 coups (bonus), +5 coups contre une vidéo (une fois par partie), ou abandon (−1 vie).
- **5 bonus**, sans coût de coup : marteau, bombe, étoile, mélange, +3 coups. Tutoriel des bonus au
  niveau 3, avec une bombe offerte.
- Fiches « Nouveau ! » à la première apparition de chaque mécanique (`INTROS`), page « Comment jouer ».
- Tutoriel du niveau 1 : plateau imposé (`TUT_FIXED`), vérifié par simulation (`simulateTutorial`)
  pour que les 3 coups guidés se passent toujours comme prévu.
- Rappels proposés après le niveau 2 ; interstitielles après les niveaux 3, 5, 7… : une partie terminée sur 2, gagnée ou perdue, comptée dès le niveau 1 (`jeu.json`).

## État d'avancement

- Version 2.2.6 (décembre 2026) : première pub à la fin du niveau 3 (et non plus du 4), puis tous les
  2 niveaux : le kit compte les parties dès le niveau 1 (décision du propriétaire, 27/12/2026).
- Version 2.2.5 (décembre 2026) : une interstitielle toutes les 2 parties dès le niveau 3 (décision du
  propriétaire, 27/12/2026 : aucune pub vue en 5 niveaux). Le kit garde maintenant le compte des parties et
  l'heure de la dernière pub d'un lancement à l'autre (avant, chaque relance remettait le compte à zéro).
- Version 2.2.4 (décembre 2026) : autopromotion avec vidéo et démo jouable de Ça Roule et de Max (kit).
- Version 2.2.3 (décembre 2026) : écran figé sur le plateau après la victoire et une interstitielle (retour
  testeur, fin du niveau 17 ; les statistiques montrent le même blocage aux niveaux 18 et 19, toujours après
  une pub). Le kit attend maintenant la fermeture de l'interstitielle et redessine l'écran ensuite ; un niveau
  terminé resté sans fenêtre se quitte par le bouton pause (`sortieDeSecours`, statistique `end_rescue`).
- Version 2.2.2 (décembre 2026) : jeu bloqué après « +5 coups » quand la vidéo était fermée avant la fin
  (retour testeur, niveau 17). Le plugin AdMob ne répondait jamais : le kit écoute maintenant la fermeture.
- Version 2.2 (décembre 2026) : les cases givrées deviennent des notes gelées (retour testeur : on
  pouvait déplacer les notes sur le givre, l'obstacle ne gênait pas).
- Version 2.1 : jeu complet et jouable dans le navigateur (60 niveaux, tutoriels, boutique, rappels).
- Pubs et achats branchés sur les vrais SDK (AdMob, RevenueCat). Décembre 2026 : appli Android en test
  fermé sur Google Play, clé RevenueCat Android dans `jeu.json` (projet RevenueCat « Smob Gaming »,
  5 produits ponctuels créés dans Play Console). Pas encore de clé iOS.
- Avant la production : suivre la checklist de `docs/publication.md` (`admob.test`, etc.).
- Novembre 2026 : passage au kit commun. Corrigé au passage : la bannière restait visible ~350 ms au
  début de chaque partie.

## Points d'attention

- Sauvegarde `localStorage` `melopop.v1` : `{unlocked, stars, best, lives, livesTs, sound, music,
  haptics, boosters, boosterTutoDone, boosterSeen, lastGift, tutorialDone, intros, noAds, bought, notif}`.
  Ne jamais renommer ces champs.
- `lastGift` est désormais la date **locale** (avant : date UTC). Effet unique : un joueur peut
  rouvrir un cadeau le jour du changement. Sans conséquence.
- Objet de débogage : `window.__melopop` (`state` avec `gelees`, `startLevel`, `save`, `levelCard`, `Stats`,
  `coupRobot` qui joue le meilleur coup pour les notes gelées, `rapide(0.03)` qui accélère les animations), utilisé par les tests.
- **Statistiques anonymes** (`Kit.Stats`, PostHog) : `Stats.init` au démarrage (champs `uid` et `stats` de la
  sauvegarde), `Stats.debut` dans `startLevel`, `gagne` dans `onWin`, `echec` dans `checkEnd`, `quitter` à
  l'abandon (pause, « Abandonner »), plus `booster_used`, `tutorial_done`, `gift_open`, `shop_open`,
  `reminder_set`. Réglage « Statistiques anonymes » dans les réglages du kit. Liste : `docs/statistiques.md`.
- Les boutons des fenêtres utilisent les classes du kit (`kit-btn big`, `ghost`, `reward`,
  `danger-fill`, `petit`), les titres `kit-surtitre`, les rangées `kit-rang`.
- Le bouton « Jouer » et plusieurs éléments sont animés en continu : dans les tests Playwright,
  cliquer avec `force: true` après avoir attendu l'élément (helper `clic`).

## Idées

- Plus de types d'obstacles : cadenas, cases vides.
- Musique et sons enregistrés par un musicien.
