// Kit — publicités.
// • Dans l'appli native (Capacitor) : Google AdMob via @capacitor-community/admob, avec le formulaire
//   de consentement RGPD (UMP) de Google et la demande ATT sur iOS.
// • Dans un navigateur : publicités simulées, pour tester le parcours.
//
// Identifiants et réglages : jeu.json › admob et jeu.json › interstitielle (voir docs/monetisation.md).
// Règles communes (CLAUDE.md) : bannière jamais pendant le jeu, interstitielle plafonnée,
// vidéos récompensées toujours au choix du joueur.
import { config } from "./config.js";
import { estNatif, plateforme, plugin } from "./plateforme.js";
import { Stats } from "./stats.js";
import { ecranPromo } from "./promo.js";

/** Règles de fréquence par défaut des interstitielles. Un jeu peut les ajuster dans jeu.json, sans descendre sous 2 minutes. */
export const REGLES_INTERSTITIELLE = { toutesLes: 2, delaiMin: 120, aPartirDuNiveau: 3 };
/** Autopromotion : une interstitielle sur `toutesLes` montre un autre jeu de l'équipe au lieu d'une pub de la régie. */
export const REGLES_AUTOPROMO = { toutesLes: 3 };
const CLE_AUTOPROMO = "kit.autopromo";
/** Compteur des interstitielles, gardé d'un lancement à l'autre (une clé par jeu). */
const clePubs = () => `kit.pubs.${config().id || "jeu"}`;

let ready = false;
let canRequestAds = false;
let privacyRequired = false;
let gamesSinceAd = 0;
let lastAdAt = 0;
let removeAds = false;
let bannerWanted = false;
let interstitiellesMontrees = 0;
let pubsLues = false;

const regles = () => ({ ...REGLES_INTERSTITIELLE, ...(config().interstitielle || {}) });
const testing = () => config().admob?.test !== false;
const ids = () => {
  const a = config().admob || {};
  return a[plateforme()] || a.android || {};
};
const AdMob = () => plugin("AdMob");

/**
 * Parties terminées depuis la dernière pub et heure de celle-ci, gardées dans le stockage local : sinon une
 * relance de l'appli remettait tout à zéro, et un joueur qui joue par petites sessions ne voyait presque
 * jamais de pub (retour testeur, Mélo Pop, décembre 2026). Relues une fois par lancement.
 */
function lirePubs() {
  if (pubsLues) return;
  pubsLues = true;
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(clePubs()) || "{}") || {};
    if (Number.isInteger(v.parties) && v.parties >= 0) gamesSinceAd = Math.max(gamesSinceAd, v.parties);
    // une heure dans le futur (horloge du téléphone changée) ne doit pas bloquer les pubs
    if (Number.isFinite(v.derniere) && v.derniere <= Date.now()) lastAdAt = Math.max(lastAdAt, v.derniere);
  } catch (e) { /* stockage illisible : on repart de zéro */ }
}
function ecrirePubs() {
  try { globalThis.localStorage?.setItem(clePubs(), JSON.stringify({ parties: gamesSinceAd, derniere: lastAdAt })); } catch (e) { /* stockage indisponible */ }
}

/** Prépare les pubs suivantes. `quoi` : "interstitielle", "recompensee" ou les deux (par défaut). */
async function preload(quoi) {
  if (!estNatif() || !canRequestAds) return;
  if (quoi !== "recompensee") {
    try { await AdMob().prepareInterstitial({ adId: ids().interstitielle, isTesting: testing() }); } catch (e) { /* réessayé plus tard */ }
  }
  if (quoi !== "interstitielle") {
    try { await AdMob().prepareRewardVideoAd({ adId: ids().recompensee, isTesting: testing() }); } catch (e) { /* idem */ }
  }
}

/**
 * Au retour d'une pub plein écran : force la vue web à se redessiner. Sur certains Android, l'écran du jeu
 * restait figé sur l'image d'avant la pub alors que le jeu continuait dessous (retour testeur, Mélo Pop,
 * fin du niveau 17). Un changement de style invisible et un « resize » obligent le navigateur à repeindre.
 */
function redessiner() {
  const doc = globalThis.document;
  if (!doc?.documentElement) return;
  const el = doc.documentElement;
  el.style.opacity = "0.999";
  const raf = globalThis.requestAnimationFrame || ((f) => setTimeout(f, 16));
  raf(() => raf(() => { el.style.opacity = ""; }));
  try { globalThis.dispatchEvent?.(new Event("resize")); } catch (e) { /* pas de fenêtre */ }
}

/**
 * Interstitielle dans l'appli. showInterstitial() répond dès que la pub s'affiche, pas quand le joueur la
 * ferme : le jeu continuait sous la pub et préparait déjà la suivante pendant qu'elle était à l'écran.
 * On attend donc sa fermeture (événement du plugin), avec deux secours pour ne jamais rester suspendu :
 * le jeu redevient visible (la pub a quitté l'écran) ou un délai maximal.
 * Résout { montree, via, ms } ; via : "fermee", "visible", "delai", ou "echec" (pub pas prête, pas affichée).
 */
function montrerInterstitielle() {
  const A = AdMob();
  const doc = globalThis.document;
  return new Promise((resolve) => {
    const t0 = Date.now();
    let fini = false, cache = false, minuteur = null;
    const ecoutes = [];
    const surVisibilite = () => {
      if (doc.hidden) cache = true;
      // revenu au premier plan après avoir été caché par la pub : petit délai pour laisser passer l'événement
      else if (cache) setTimeout(() => finir("visible"), 1500);
    };
    const finir = (via) => {
      if (fini) return;
      fini = true;
      clearTimeout(minuteur);
      doc?.removeEventListener?.("visibilitychange", surVisibilite);
      for (const e of ecoutes) Promise.resolve(e).then((h) => h?.remove?.()).catch(() => {});
      resolve({ montree: via !== "echec", via, ms: Date.now() - t0 });
    };
    const ecouter = (nom, f) => { try { ecoutes.push(A.addListener(nom, f)); } catch (e) { /* plugin sans événements */ } };
    ecouter("interstitialAdDismissed", () => finir("fermee"));
    ecouter("interstitialAdFailedToShow", () => finir("echec"));
    doc?.addEventListener?.("visibilitychange", surVisibilite);
    minuteur = setTimeout(() => finir("delai"), Ads.delaiSecoursInterstitielle);
    let montre;
    try { montre = Promise.resolve(A.showInterstitial()); } catch (e) { montre = Promise.reject(e); }
    // la promesse est tenue dès l'affichage : seule la fermeture (ou un secours) termine l'attente
    montre.catch(() => finir("echec"));
  });
}

/**
 * Vidéo récompensée dans l'appli. Résout true si le joueur a gagné la récompense.
 * Selon la version du plugin AdMob, showRewardVideoAd() ne répond jamais quand le joueur ferme la vidéo
 * avant la fin ou quand elle ne s'affiche pas (jusqu'à la 8.4, la promesse n'est tenue qu'à la récompense).
 * Le jeu qui l'attend restait alors bloqué (retour testeur, Mélo Pop : « +5 coups » au niveau 17, il
 * fallait fermer l'appli). On écoute donc aussi les événements de fermeture et d'échec.
 */
function montrerRecompensee() {
  const A = AdMob();
  return new Promise((resolve) => {
    let fini = false, recompense = false;
    const ecoutes = [];
    const finir = (v) => {
      if (fini) return;
      fini = true;
      for (const e of ecoutes) Promise.resolve(e).then((h) => h?.remove?.()).catch(() => {});
      resolve(v);
    };
    const ecouter = (nom, f) => { try { ecoutes.push(A.addListener(nom, f)); } catch (e) { /* plugin sans événements */ } };
    ecouter("onRewardedVideoAdReward", () => { recompense = true; });
    // La récompense arrive normalement avant la fermeture ; petit délai au cas où les messages se croisent.
    ecouter("onRewardedVideoAdDismissed", () => setTimeout(() => finir(recompense), 400));
    ecouter("onRewardedVideoAdFailedToShow", () => finir(recompense));
    let montre;
    try { montre = Promise.resolve(A.showRewardVideoAd()); } catch (e) { montre = Promise.reject(e); }
    montre.then(() => { recompense = true; finir(true); }, () => finir(recompense));
  });
}

/* ---------- Autopromotion : les jeux se font de la pub les uns pour les autres ---------- */
function lireAutopromo() {
  try { return JSON.parse(globalThis.localStorage?.getItem(CLE_AUTOPROMO) || "{}") || {}; } catch (e) { return {}; }
}
function ecrireAutopromo(v) {
  try { globalThis.localStorage?.setItem(CLE_AUTOPROMO, JSON.stringify(v)); } catch (e) { /* stockage indisponible */ }
}
/** Lien du jeu pour cette plateforme : store dans l'appli (s'il y est publié), site web dans le navigateur. */
function lienJeu(j) {
  if (!estNatif()) return j.web || "";
  return plateforme() === "ios" ? j.ios : j.android;
}
/** Le prochain jeu à montrer (à tour de rôle), sans ceux sur lesquels le joueur a déjà cliqué. */
function prochainJeu() {
  const jeux = (config().autopromo?.jeux || []).filter((j) => lienJeu(j));
  const etat = lireAutopromo(), clics = etat.clics || {};
  const dispo = jeux.filter((j) => !clics[j.id]);
  if (!dispo.length) return null;
  const j = dispo[(etat.tour || 0) % dispo.length];
  ecrireAutopromo({ ...etat, tour: (etat.tour || 0) + 1 });
  return j;
}
/**
 * Compte les interstitielles, d'un lancement à l'autre : une partie courte n'en montre qu'une ou deux, et
 * un compteur remis à zéro à chaque lancement n'arriverait presque jamais à celle de l'autopromotion.
 */
function compterInterstitielle() {
  const etat = lireAutopromo();
  interstitiellesMontrees = (etat.interstitielles ?? interstitiellesMontrees) + 1;
  ecrireAutopromo({ ...etat, interstitielles: interstitiellesMontrees });
  return interstitiellesMontrees;
}
/** Montre un autre jeu de l'équipe. Résout true si un jeu a été montré. */
async function montrerAutopromo(Ads, levelNumber) {
  const ecran = Ads.ecranPromo || (globalThis.document
    ? (jeu) => ecranPromo(jeu, {
      parent: Ads.parentPromo?.(),
      surDemo: (ouverte) => Ads.surDemo?.(ouverte),
      surJeu: () => Stats.track("promo_demo", { cible: jeu.id }),
    })
    : null);
  const j = ecran && prochainJeu();
  if (!j) return false;
  Stats.track("promo_vue", { cible: j.id, level: levelNumber });
  let oui = false;
  // une promo en panne ne doit jamais empêcher de passer au niveau suivant
  try { oui = await ecran(j); } catch (e) { console.warn("Autopromotion", e); }
  if (oui) {
    Stats.track("promo_clic", { cible: j.id, via: typeof oui === "string" ? oui : "fiche" });
    const etat = lireAutopromo();
    ecrireAutopromo({ ...etat, clics: { ...(etat.clics || {}), [j.id]: Date.now() } });
    try { globalThis.open?.(lienJeu(j), "_blank"); } catch (e) { /* pas de navigateur */ }
  }
  return true;
}

/* ---------- Simulation navigateur ---------- */
function fakeAd({ title, seconds, closable }) {
  return new Promise((resolve) => {
    const el = document.createElement("div");
    el.className = "kit-pub";
    el.innerHTML = `<div class="kit-pub-boite"><small>Publicité (simulation)</small><h3>${title}</h3>
      <div class="kit-pub-compte">${seconds}</div><button class="kit-btn" disabled>Fermer</button></div>`;
    document.body.appendChild(el);
    const btn = el.querySelector("button");
    const count = el.querySelector(".kit-pub-compte");
    let s = seconds;
    const timer = setInterval(() => {
      s--;
      count.textContent = s > 0 ? s : "✓";
      if (s <= 0) { clearInterval(timer); btn.disabled = false; }
    }, 1000);
    if (closable) btn.disabled = false;
    btn.onclick = () => {
      clearInterval(timer);
      el.remove();
      resolve(s <= 0);
    };
  });
}
function fakeBanner(show) {
  let el = document.getElementById("kit-banniere-simulee");
  if (show && !el) {
    el = document.createElement("div");
    el.id = "kit-banniere-simulee";
    el.textContent = "Bannière publicitaire (simulation)";
    document.body.appendChild(el);
  }
  document.body.classList.toggle("kit-banniere-simulee", show);
}

export const Ads = {
  get native() { return estNatif(); },

  /**
   * Simulation utilisée dans le navigateur. Remplaçable (tests, ou jeu qui veut son propre écran de pub) :
   * pub({ title, seconds, closable }) → Promise<boolean vue jusqu'au bout>, banniere(visible).
   */
  simulateur: { pub: fakeAd, banniere: fakeBanner },

  /**
   * Écran de l'autopromotion, remplaçable par le jeu : (jeu) → Promise<true si le joueur veut le découvrir>.
   * jeu = { id, nom, accroche, icone (image data:), affiche, demo, web, android, ios }.
   * Par défaut : l'écran du kit (promo.js), avec la démo jouable du jeu.
   */
  ecranPromo: null,
  /** Où poser l'écran du kit : () => élément. Par défaut, body (Max : son conteneur, qui pivote avec le jeu). */
  parentPromo: null,
  /** (ouverte) => … : une démo jouable s'ouvre ou se ferme. Elle a ses propres sons : le jeu coupe sa musique. */
  surDemo: null,

  /** Vrai entre showBanner() et hideBanner() (utile aux tests et au débogage). */
  get bannerShown() { return bannerWanted; },

  async init() {
    if (!estNatif()) {
      ready = true; canRequestAds = true;
      if (bannerWanted) this.showBanner(); // bannière demandée avant l'initialisation
      return;
    }
    const A = AdMob();
    if (!A) { console.warn("AdMob : plugin absent"); return; }
    try {
      await A.initialize({ initializeForTesting: testing() });
      // Consentement RGPD (formulaire Google UMP, à configurer dans la console AdMob).
      let info = await A.requestConsentInfo();
      if (info.isConsentFormAvailable && info.status === "REQUIRED") {
        info = await A.showConsentForm();
      }
      canRequestAds = info.canRequestAds !== false;
      privacyRequired = info.privacyOptionsRequirementStatus === "REQUIRED";
      // iOS : App Tracking Transparency (le message vient de Info.plist, écrit par configure-admob.mjs).
      if (plateforme() === "ios") {
        try {
          const st = await A.trackingAuthorizationStatus();
          if (st.status === "notDetermined") await A.requestTrackingAuthorization();
        } catch (e) { /* iOS < 14 */ }
      }
      ready = true;
      preload();
      if (bannerWanted) this.showBanner();
    } catch (e) {
      console.warn("AdMob indisponible", e);
    }
  },

  /** Achat « Sans pub » : coupe bannières et interstitielles (les vidéos récompensées restent). */
  setRemoveAds(v) {
    removeAds = !!v;
    if (removeAds) this.hideBanner();
  },
  get removeAds() { return removeAds; },

  /** Faut-il afficher un bouton « Confidentialité et publicité » dans les réglages ? */
  get privacyOptionsRequired() { return privacyRequired; },

  async showPrivacyOptions() {
    if (estNatif()) { try { await AdMob().showPrivacyOptionsForm(); } catch (e) { console.warn(e); } }
  },

  /** Bannière en bas de l'écran. À n'appeler que sur un écran hors jeu (menus, carte). */
  async showBanner() {
    bannerWanted = true;
    if (removeAds || !ready) return;
    if (!estNatif()) { this.simulateur.banniere(true); return; }
    if (!canRequestAds) return;
    try {
      await AdMob().showBanner({
        adId: ids().banniere, adSize: "ADAPTIVE_BANNER", position: "BOTTOM_CENTER", margin: 0, isTesting: testing(),
      });
      if (bannerWanted && !removeAds) document.body.classList.add("kit-banniere");
      else await AdMob().hideBanner();
    } catch (e) { console.warn(e); }
  },

  async hideBanner() {
    bannerWanted = false;
    if (globalThis.document) document.body.classList.remove("kit-banniere");
    if (!estNatif()) { if (globalThis.document) this.simulateur.banniere(false); return; }
    try { await AdMob().hideBanner(); } catch (e) { /* pas de bannière */ }
  },

  /** Vrai si maybeInterstitial(levelNumber), appelé maintenant, montrerait une pub. Ne change aucun compteur. */
  interstitiellePrevue(levelNumber) {
    const r = regles();
    if (removeAds || !ready) return false;
    lirePubs();
    return levelNumber >= r.aPartirDuNiveau && gamesSinceAd + 1 >= r.toutesLes && Date.now() - lastAdAt >= r.delaiMin * 1000;
  },

  /** Temps écoulé depuis la dernière pub (ms), vidéos récompensées comprises. */
  depuisDernierePub() { lirePubs(); return Date.now() - lastAdAt; },

  /** Pas d'interstitielle avant le délai minimal (après une demande de note). Le compte des parties continue. */
  repousser() { lirePubs(); lastAdAt = Date.now(); ecrirePubs(); },

  /**
   * À appeler à la fin de chaque partie (gagnée ou perdue), quand le joueur quitte l'écran de fin.
   * N'affiche une pub que si les règles le permettent. Résout true si une pub a été montrée.
   */
  async maybeInterstitial(levelNumber) {
    if (removeAds || !ready) return false;
    // toutes les parties comptent, dès le niveau 1, mais aucune pub avant `aPartirDuNiveau` :
    // avec une partie sur 2 dès le niveau 3, les pubs tombent après les niveaux 3, 5, 7…
    lirePubs();
    const prevue = this.interstitiellePrevue(levelNumber);
    gamesSinceAd++;
    if (!prevue) { ecrirePubs(); return false; }
    gamesSinceAd = 0;
    lastAdAt = Date.now();
    ecrirePubs();
    // une fois sur `autopromo.toutesLes` : un autre jeu de l'équipe à la place de la pub de la régie
    const promo = { ...REGLES_AUTOPROMO, ...(config().autopromo || {}) };
    const numero = compterInterstitielle();
    if (promo.toutesLes > 0 && numero % promo.toutesLes === 0 && await montrerAutopromo(this, levelNumber)) return true;
    Stats.track("ad_interstitial", { level: levelNumber });
    if (!estNatif()) { await this.simulateur.pub({ title: "Pub interstitielle", seconds: 3, closable: false }); return true; }
    if (!canRequestAds) return montrerAutopromo(this, levelNumber);
    const r2 = await montrerInterstitielle();
    // la suivante seulement une fois celle-ci partie de l'écran
    preload("interstitielle");
    // pas de pub prête chez la régie (hors ligne…) : on montre plutôt un de nos jeux
    if (!r2.montree) return montrerAutopromo(this, levelNumber);
    redessiner();
    // via ≠ « fermee » : le plugin n'a pas signalé la fermeture (piste du jeu figé après une pub)
    Stats.track("ad_interstitial_closed", { level: levelNumber, via: r2.via, ms: r2.ms });
    return true;
  },

  /** Pub récompensée. Résout `true` si le joueur l'a regardée jusqu'au bout. `place` : où (statistiques). */
  async rewarded(place = "") {
    if (!ready) return false;
    let ok = false;
    if (!estNatif()) ok = await this.simulateur.pub({ title: "Pub récompensée", seconds: 5, closable: true });
    else if (canRequestAds) {
      ok = await montrerRecompensee();
      preload();
      redessiner();
    }
    lirePubs();
    lastAdAt = Date.now(); // évite d'enchaîner avec une interstitielle
    ecrirePubs();
    Stats.track("ad_reward", { place, completed: ok });
    return ok;
  },

  /** Délai maximal d'attente de la fermeture d'une interstitielle (ms), au cas où le plugin ne la signale pas. */
  delaiSecoursInterstitielle: 90000,

  /** Remet les compteurs à zéro (tests). */
  _reinitialiser() { ready = false; canRequestAds = false; privacyRequired = false; gamesSinceAd = 0; lastAdAt = 0; removeAds = false; bannerWanted = false; interstitiellesMontrees = 0; pubsLues = false; },
};
