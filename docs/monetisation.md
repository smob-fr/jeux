# Monétisation

Tous les jeux gagnent de l'argent de la même façon : des publicités AdMob, un achat « Sans pub » et
quelques lots de bonus vendus par RevenueCat. Le code est commun (`kit/ads.js`, `kit/store.js`,
`kit/boutique.js`). Les identifiants et le catalogue de chaque jeu sont dans son `jeu.json`.

## Publicités (Google AdMob)

### Formats et règles

| Format | Où | Règle |
|---|---|---|
| Bannière adaptative, en bas | accueil, carte des niveaux, menus | jamais pendant le jeu : un clic accidentel sur le plateau est interdit par AdMob, et gâche la partie |
| Interstitielle | après une partie terminée (gagnée ou perdue), quand le joueur quitte l'écran de fin | une partie sur 2, gagnée ou perdue, comptée dès le niveau 1, aucune avant la fin du niveau 3 : pubs après les niveaux 3, 5, 7… (**Max : à chaque niveau, dès le 1-2**), au moins 2 minutes entre deux, jamais juste après une vidéo récompensée |
| Vidéo récompensée | sur un bouton que le joueur choisit | récompense annoncée sur le bouton, accordée seulement si la vidéo est vue jusqu'au bout |

Les valeurs par défaut sont dans `kit/ads.js`. Un jeu peut les ajuster dans `jeu.json`
(`interstitielle.toutesLes`, `interstitielle.delaiMin` en secondes, `interstitielle.aPartirDuNiveau`),
sans jamais les rendre plus agressives sans en parler au propriétaire. Le délai de 2 minutes et le niveau 2
sont des minimums contrôlés par `npm run verifier`. Max a `toutesLes: 1` et `aPartirDuNiveau: 2` (décision du propriétaire, 27/12/2026 : 3 pubs
en 29 minutes de jeu avec une partie sur 3). Règle commune depuis le 27/12/2026 (décision du propriétaire,
aucune pub vue en 5 niveaux de Mélo Pop) : une partie sur 2 dès le niveau 3, au lieu d'une sur 3 dès le niveau 4. Les parties comptent dès le niveau 1
(`aPartirDuNiveau` ne fait que retarder la première pub) : pubs après les niveaux 3, 5, 7… (décision du 27/12/2026). Le compte des parties et l'heure de la dernière pub sont gardés dans le stockage local
(`kit.pubs.<id>`) : une relance de l'appli ne les remet pas à zéro.

Récompenses habituelles : +1 vie, +1 bonus, +5 coups (Mélo Pop : à volonté depuis la 2.4.1), une aide, un objet
exclusif (style de voiture, émeraude).

« Sans pub » coupe bannières et interstitielles. Les vidéos récompensées restent proposées, car le
joueur les choisit.

### Autopromotion : nos jeux se font de la pub entre eux

Une interstitielle sur 3 (`autopromo.toutesLes` dans `jeu.json`, 3 par défaut) n'est pas une pub de la
régie : c'est la démo d'un autre de nos jeux, jouable dès l'ouverture, avec « Télécharger » toujours visible.
Elle est imposée 10 secondes (compteur en haut à droite), puis une croix prend la place du compteur
(`DUREE_IMPOSEE` dans `kit/promo.js` ; Google Play interdit plus de 15 secondes, et plus de 5 pour les enfants). Elle compte comme une interstitielle : les règles de fréquence ne
changent pas, et elle disparaît avec « Sans pub ». Quand la régie n'a pas de pub prête (hors ligne, pas de
remplissage), le kit montre aussi un de nos jeux. Le compte des interstitielles continue d'un lancement à
l'autre (sinon une partie courte n'arriverait presque jamais à la troisième).

- Chaque jeu à promouvoir a une section `autopromo` dans son `jeu.json` :
  `{ "accroche": "…", "icone": "chemin/vers/icone-192.png", "android": true, "ios": "" }`,
  et un dossier `promo/` : `video.mp4` (720 × 1280, sans son, avec le bouton « Télécharger gratuitement »
  dessiné en bas), `affiche.jpg` (image fixe de la vidéo) et `demo.html` (mini-partie autonome, portrait et
  paysage ; son bouton « Télécharger » appelle `window.ExitApi.exit()`, comme dans Google Ads).
- `kit/outils/installer.mjs` rassemble les autres jeux du dépôt (nom, accroche, icône intégrée, liens) dans
  la configuration de chaque jeu (`autopromo.jeux`). Avec `--promo=<dossier web>`, il y copie aussi leurs
  démos et leurs affiches (moins de 1 Mo par appli ; `video.mp4` n'est plus utilisée dans les jeux) : tout marche hors ligne. Sans cette option, ou si les fichiers
  manquent, une fiche simple s'affiche (icône, accroche, « Découvrir »).
- Liens : dans le navigateur, la version web (`https://smob-fr.github.io/jeux/<dossier>/`) ; dans l'appli,
  la fiche du store, **seulement une fois le jeu publié** : passer `autopromo.android` à `true` (Google
  Play, d'après l'`appId` ; fait pour Mélo Pop, Ça Roule et Max ; pas encore pour Mécabille) ou mettre l'identifiant numérique App Store dans
  `autopromo.ios`, puis reconstruire les autres jeux.
- Les jeux sont proposés à tour de rôle ; un jeu dont le joueur a ouvert la fiche du store n'est plus
  proposé sur cet appareil (`localStorage` › `kit.autopromo`).
- Écran : `kit/promo.js`. `Ads.parentPromo` dit où le poser (Max : `#rot`, pour pivoter avec le jeu),
  `Ads.surDemo(ouverte)` prévient quand la démo s'ouvre ou se ferme (Mélo Pop coupe sa musique), et
  `Ads.ecranPromo` le remplace entièrement.
- Quoi que fasse le joueur (démo fermée, store ouvert), `maybeInterstitial` se termine et le jeu
  passe à la suite : chaque jeu a un test « Autopromotion » qui vérifie l'arrivée au niveau suivant.
- Statistiques : `promo_vue`, `promo_demo` et `promo_clic` (propriété `cible`).

### Consentement et vie privée

- Au lancement de l'appli : formulaire de consentement Google UMP (RGPD), puis demande ATT sur iOS.
  Les deux messages se configurent dans la console AdMob, rubrique « Confidentialité et messages ».
- Si le formulaire l'exige, les réglages affichent « Confidentialité et publicité » pour revenir sur
  son choix (`Ads.privacyOptionsRequired`).
- Le message ATT d'iOS (`NSUserTrackingUsageDescription`) est écrit par
  `kit/outils/configure-admob.mjs`, à partir du nom du jeu.

### Identifiants

Dans `jeu.json` :

```json
"admob": {
  "test": true,
  "android": { "appli": "ca-app-pub-…~…", "banniere": "ca-app-pub-…/…", "interstitielle": "…", "recompensee": "…" },
  "ios":     { "appli": "ca-app-pub-…~…", "banniere": "…", "interstitielle": "…", "recompensee": "…" }
}
```

Tant que `test` vaut `true`, ce sont les identifiants de test de Google, qui affichent des pubs de
démonstration sans risque pour le compte. Ne jamais cliquer sur ses propres vraies pubs.

## Achats intégrés (RevenueCat)

### Grille commune

| Produit | Identifiant | Type dans les stores | Prix |
|---|---|---|---|
| Sans pub | `<id>_noads` | non consommable | 3,99 € |
| Petit lot de bonus | `<id>_…` | consommable | 0,99 € |
| Lot découverte (une seule fois) ou lot moyen | `<id>_…` | consommable | 1,99 € |
| Grand lot | `<id>_…` | consommable | 4,99 € |
| Recharge de vies (si le jeu a des vies) | `<id>_lives` | consommable | 0,99 € |

Dans `jeu.json`, chaque produit a un `type` :
- `noads` : achat définitif, restaurable, relié au droit `no_ads` ;
- `once` : proposé une seule fois (lot découverte) ;
- `consumable` : peut être racheté.

Le champ `contenu` dit ce que le jeu accorde (`{ "hammer": 2, "lives": "full" }`) : c'est le jeu qui
l'interprète, le kit ne fait que le lui transmettre.

### Mise en place (une fois par jeu)

1. Compte gratuit sur **revenuecat.com** (gratuit jusqu'à 2 500 $ de revenus par mois), un projet par
   jeu, avec une appli Android et une appli iOS.
2. Créer les produits dans **Google Play Console** (Monétiser › Produits intégrés) et dans
   **App Store Connect** (Achats intégrés), avec exactement les identifiants de `jeu.json`.
3. Dans RevenueCat : importer les produits, créer le droit (*entitlement*) `no_ads` et lui rattacher
   `<id>_noads`.
4. Coller les clés publiques RevenueCat (`goog_…` et `appl_…`) dans `jeu.json` › `revenuecat`.
   Fait pour Android (décembre 2026) : Mélo Pop, Ça Roule et Max, projet RevenueCat « Smob Gaming ».
5. iOS : dans Xcode, onglet *Signing & Capabilities*, ajouter **In-App Purchase**.
6. Tester avec un compte testeur (Play Console › Tests de licence, Sandbox sur App Store Connect) :
   aucun débit réel.

## Catalogue par jeu

| Jeu | Sans pub | 0,99 € | 1,99 € | 4,99 € |
|---|---|---|---|---|
| Mélo Pop | `melopop_noads` | `melopop_pack_s` (6 bonus), `melopop_coups` (5 bonus +3 coups), `melopop_lives` (vies pleines) | `melopop_starter` (15 bonus + vies, une fois) | `melopop_pack_l` (50 bonus + vies) |
| Ça Roule | `caroule_noads` | `caroule_pouces_s` (10 👍) | `caroule_decouverte` (30 👍 + 4 aides, une fois) | `caroule_pouces_l` (100 👍) |
| Mécabille | `billes_noads` | `billes_indices_s` (5 indices) | `billes_indices_m` (15 indices) | `billes_indices_l` (50 indices) |
| Max et l'Œil de Jade | `maxjade_noads` | `maxjade_amulettes_10` | `maxjade_aventurier` (25 émeraudes + chapeau, une fois) | `maxjade_amulettes_60` |

Le tableau est complété à l'import de chaque jeu ; `npm run verifier` affiche le catalogue réel.
