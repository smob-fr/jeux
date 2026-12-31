# Publication

## Version web (GitHub Pages)

Le workflow `.github/workflows/pages.yml` construit tous les jeux à chaque envoi sur `main` et les
publie sur un seul site : `https://smob-fr.github.io/jeux/<nom>/`. Dans cette version, les pubs, les
achats et les notifications sont simulés. Sur téléphone, « Ajouter à l'écran d'accueil » installe le
jeu comme une appli.

À faire une fois : dans les réglages du dépôt sur GitHub, *Pages* › *Source* : **GitHub Actions**.
Le détail (adresses, déroulé du workflow, ajout d'un jeu, vérification en local) est dans la
section « Publication web » du `CLAUDE.md` racine.

Les anciens dépôts (`smob-fr/melopop`, `smob-fr/ca-roule`, `smob-fr/max-oeil-de-jade`) gardent leur
propre site tant qu'ils ne sont pas archivés : les testeurs peuvent continuer à utiliser les anciens
liens pendant la transition.

## Construire les applis

### Par GitHub, sans rien installer (Android)

Le processus **« Appli Android »** (`.github/workflows/android.yml`) fabrique le fichier `.aab` d'un jeu :
onglet *Actions* › « Appli Android » › *Run workflow* › choisir le jeu. Au bout de quelques minutes, le
fichier est à télécharger en bas de la page de la fabrication (*Artifacts*), puis à envoyer dans la Play
Console. Il construit le jeu, crée le projet Android, y met l'identifiant AdMob, l'icône et l'écran de
démarrage (`assets/`), le numéro de version (`jeu.json › version`, code = numéro de la fabrication),
l'orientation (`jeu.json › orientation`, « paysage » pour Max) et la signature
(`kit/outils/preparer-android.mjs`).

**La clé d'envoi** (une seule fois, commune à tous les jeux) :
1. *Settings* › *Secrets and variables* › *Actions* › *New repository secret* : `ANDROID_KEYSTORE_PASSWORD`,
   un mot de passe d'au moins 16 caractères, à garder aussi dans un gestionnaire de mots de passe.
2. *Actions* › « Clé d'envoi Android » › *Run workflow*.
3. Télécharger l'artifact `cle-envoi-android` : en garder une copie de sauvegarde, copier le contenu de
   `cle-envoi.base64.txt` dans un nouveau secret `ANDROID_KEYSTORE_BASE64`, puis **supprimer l'artifact**
   de la page (le dépôt est public).
4. Dans la Play Console, à la première version de chaque appli, accepter la **signature des applis par
   Google Play** : Google garde la vraie clé de l'appli, la nôtre ne sert qu'à envoyer les versions (si elle
   est perdue, on peut la remplacer : « Réinitialiser la clé d'importation »).

### Sur son ordinateur

Il faut Node 20 ou plus, **Android Studio** pour Android, et un **Mac avec Xcode** pour iOS. Depuis
le dossier du jeu :

```bash
npm install
npm run build          # construit le dossier web (webDir) avec le kit
npm run add:android    # une fois : crée android/ et y ajoute la config AdMob
npm run add:ios        # une fois, sur Mac : crée ios/
npm run assets         # icône et écran de démarrage, à partir de assets/
npm run android        # ouvre Android Studio → Build › Generate Signed Bundle (.aab)
npm run ios            # ouvre Xcode → Product › Archive
```

Après chaque modification du jeu ou du kit : `npm run build` puis `npx cap sync`.

Les dossiers `android/` et `ios/` sont générés et ne sont pas versionnés tant qu'on n'y fait pas de
modification à la main.

## Checklist avant publication

1. **Tests** : `npm test` à la racine du dépôt, tout passe.
2. **AdMob** (admob.google.com) : créer 2 applis (Android et iOS) et, pour chacune, 3 blocs
   d'annonces (bannière adaptative, interstitielle, récompensée). Coller les identifiants dans
   `jeu.json` › `admob`, puis passer `admob.test` à `false`.
   Fait pour Android le 2 décembre 2026 (compte AdMob `pub-3211511860416654`, Mélo Pop, Ça Roule, Max) ;
   `admob.test` reste à `true` jusqu'à la publication. Message RGPD publié pour les 3 applis.
3. **Identifiants d'application AdMob** dans les projets natifs : `npm run admob:config` (relit
   `jeu.json`).
4. AdMob › Confidentialité et messages : activer le **message RGPD** et le **message ATT** (iOS).
5. Publier un fichier **app-ads.txt** sur le site web du développeur, déclaré comme site du
   développeur dans les deux stores. Une seule ligne par compte AdMob, commune à tous les jeux.
6. **Achats intégrés** : produits créés dans les deux stores, droit `no_ads`, clés RevenueCat dans
   `jeu.json` (voir `docs/monetisation.md`).
7. **Statistiques** : la politique de confidentialité mentionne les statistiques anonymes (modèle dans
   celle de Mélo Pop) ; dans Google Play « Sécurité des données », déclarer « Interactions avec
   l'appli » (analytique, non associées à l'identité). Dans App Store Connect, « Usage Data › Product
   Interaction », non lié à l'utilisateur, pas de suivi.
8. `appId` définitif dans `capacitor.config.json` (`fr.smob.<id>`) ; numéro de version augmenté dans
   `package.json` et `jeu.json`.
9. **Icône et écran de démarrage** : `assets/icon-only.png` 1024×1024, `assets/splash.png`
   2732×2732, puis `npm run assets`.
10. **Politique de confidentialité** : une page par jeu, publiée avec le site, à indiquer dans les deux
   stores (éditeur : Smob Gaming, Sébastien Baury ; contact seb.baury@gmail.com) :
   - Mélo Pop : https://smob-fr.github.io/jeux/melopop/privacy.html (`jeux/melopop/www/privacy.html`) ;
   - Ça Roule : https://smob-fr.github.io/jeux/ca-roule/privacy.html (`jeux/ca-roule/src/privacy.html`) ;
   - Max : https://smob-fr.github.io/jeux/max/privacy.html (`jeux/max/privacy.html`) ;
   - Mécabille : https://smob-fr.github.io/jeux/billes/privacy.html (`jeux/billes/web/privacy.html`).
   Un nouveau jeu part de l'une d'elles (données, statistiques, publicité, achats, rappels).
11. **Google Play Console** (25 $ une fois) : formulaire « Sécurité des données » (identifiant
    publicitaire collecté), case « Contient des annonces », classification du contenu, et test fermé
    avec 12 testeurs pendant 14 jours pour un nouveau compte personnel.
12. **App Store Connect** (99 $ par an) : « App Privacy » (Identifiers › Device ID, utilisé pour la
    publicité tierce), classification d'âge, capacité In-App Purchase dans Xcode.
13. **Fiche des stores** : titre, textes en français, captures d'écran (téléphone et tablette).
14. **Essai sur un vrai téléphone** : pubs de test, consentement, achat avec un compte testeur,
    restauration après réinstallation, notifications (et leur absence la nuit), mode avion, retour
    au premier plan.

## Mécabille : ce qu'il reste à créer (compte du propriétaire)

Tout le reste est prêt dans le dépôt (`jeux/billes/`, fiche et images dans `docs/fiches/`).

1. **Google Play Console** : nouvelle application « Mécabille », jeu gratuit, identifiant `fr.smob.billes` (définitif).
2. **AdMob** : une application Android « Mécabille » et 3 blocs (bannière, interstitielle, avec récompense) ; message RGPD
   étendu à cette application. Coller les 4 identifiants dans `jeux/billes/jeu.json` › `admob.android`, puis `admob.test` à `false`.
3. **RevenueCat** (projet « Smob Gaming ») : une application Android `fr.smob.billes` ; coller sa clé `goog_…` dans `revenuecat.android`.
4. **Produits** dans la Play Console, puis importés dans RevenueCat : `billes_noads` (3,99 €, non consommable, droit `no_ads`),
   `billes_indices_s` (0,99 €), `billes_indices_m` (1,99 €), `billes_indices_l` (4,99 €), consommables.
5. *Actions* › « Appli Android » › `billes` : envoyer le `.aab` en test interne, puis en test fermé.
6. Une fois le jeu en ligne : `autopromo.android` à `true` dans `jeu.json`. Le bouton « Noter le jeu » apparaît, et nos autres applis
   montrent Mécabille à leur prochaine version (dans la version web, c'est déjà le cas).
