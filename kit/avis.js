// Kit — demander une note sur le store, au bon moment (maquette validée par le propriétaire le 30/12/2026).
// • Dans l'appli : la fenêtre de notation de Google Play (ou de l'App Store), par @capacitor-community/in-app-review.
// • Dans un navigateur : une fenêtre simulée, pour tester le parcours.
//
// Seulement pour un jeu publié dont jeu.json contient "avis": true.
// Règles de Google : aucune question avant la fenêtre (« Tu aimes le jeu ? »), aucune récompense en échange,
// rien par-dessus, et pas de bouton qui l'ouvre : Google limite les demandes, elle peut ne pas s'afficher.
// Le bouton « Noter le jeu » des réglages ouvre donc la page du store (Avis.ouvrirStore).
// Le store ne dit jamais si le joueur a noté.
import { config } from "./config.js";
import { estNatif, plateforme, plugin } from "./plateforme.js";
import { Stats } from "./stats.js";
import { Ads } from "./ads.js";
import { aujourdhui } from "./cadeau.js";

/** Un niveau sur 10, 3 étoiles, 2 jours de jeu au moins ; 3 demandes au plus, à 60 jours d'écart ; pas à moins de 30 s d'une pub. */
export const REGLES_AVIS = { tousLes: 10, etoiles: 3, joursJoues: 2, delaiJours: 60, maximum: 3, delaiPub: 30 };
const JOUR = 24 * 3600e3;

/** Clé à part de la sauvegarde du jeu : effacer sa progression ne remet pas les demandes à zéro. */
const cle = () => `kit.avis.${config().id || "jeu"}`;
function lireAvis() {
  let v = {};
  try { v = JSON.parse(globalThis.localStorage?.getItem(cle()) || "{}") || {}; } catch (e) { /* illisible : on repart de zéro */ }
  const nombre = (n) => (Number.isFinite(n) && n > 0 ? n : 0);
  return { jour: typeof v.jour === "string" ? v.jour : "", jours: nombre(v.jours), demandes: nombre(v.demandes), derniere: nombre(v.derniere) };
}
function ecrireAvis(v) {
  try { globalThis.localStorage?.setItem(cle(), JSON.stringify(v)); return true; } catch (e) { return false; }
}

/**
 * Fenêtre du store. Résout "reponse" (fermée, ou non affichée), "echec", "toucher" ou "delai".
 * Le jeu ne doit jamais rester bloqué si le plugin ne répond pas : passé `delaiToucher` (le temps que la fenêtre
 * arrive), un toucher reçu par le jeu prouve qu'elle n'est pas devant ; un délai maximal sert de dernier secours.
 */
function fenetreNative(P) {
  return new Promise((resolve) => {
    const doc = globalThis.document;
    let minuteur = null;
    const finir = (issue) => {
      clearTimeout(minuteur);
      doc?.removeEventListener?.("pointerdown", surToucher, true);
      resolve(issue);
    };
    const t0 = Date.now();
    const surToucher = () => { if (Date.now() - t0 >= Avis.delaiToucher) finir("toucher"); };
    doc?.addEventListener?.("pointerdown", surToucher, true);
    minuteur = setTimeout(() => finir("delai"), Avis.delaiSecours);
    let demande;
    try { demande = Promise.resolve(P.requestReview()); } catch (e) { demande = Promise.reject(e); }
    demande.then(() => finir("reponse"), () => finir("echec"));
  });
}

function fenetreSimulee() {
  return new Promise((resolve) => {
    const el = document.createElement("div");
    el.className = "kit-pub kit-avis";
    el.innerHTML = `<div class="kit-pub-boite" role="dialog" aria-modal="true"><small>Fenêtre de Google Play (simulation)</small><h3></h3>
      <div class="kit-avis-etoiles" aria-hidden="true">☆☆☆☆☆</div><button class="kit-btn">Fermer</button></div>`;
    el.querySelector("h3").textContent = config().nom;
    document.body.appendChild(el);
    el.querySelector("button").onclick = () => { el.remove(); resolve(); };
  });
}

export const Avis = {
  /** Remplaçable par les tests. */
  simulateur: fenetreSimulee,
  /** Attente maximale de la réponse du store (ms). */
  delaiSecours: 120000,
  /** Avant ce délai (ms), un toucher est celui d'un joueur impatient : la fenêtre du store est encore en route. */
  delaiToucher: 4000,

  /** Page du jeu sur le store ("" si le jeu n'y est pas). Dans le navigateur : Google Play. */
  get lien() {
    if (config().avis !== true) return "";
    const l = config().stores || {};
    return (plateforme() === "ios" ? l.ios : l.android) || "";
  },

  /** Bouton « Noter le jeu ». */
  ouvrirStore() {
    Stats.track("avis_lien", {});
    try { globalThis.open?.(this.lien, "_blank"); } catch (e) { /* pas de navigateur */ }
  },

  /** À appeler au lancement : compte les jours de jeu différents. */
  noterJour() {
    if (config().avis !== true) return;
    const v = lireAvis(), jour = aujourdhui();
    if (v.jour !== jour) ecrireAvis({ ...v, jour, jours: v.jours + 1 });
  },

  /**
   * Faut-il demander une note après cette victoire ? premiere : niveau gagné pour la première fois.
   * Non si une interstitielle va suivre, ou si une pub vient de passer. Réponse immédiate, sans rien afficher.
   * remplacePub : pour un jeu qui a une pub à chaque niveau (Max), la demande prend la place de l'interstitielle.
   * Un jeu sans étoiles passe etoiles : 3 quand la victoire est belle, 0 sinon.
   */
  doitDemander({ niveau, etoiles, premiere, remplacePub = false }) {
    const r = REGLES_AVIS;
    if (config().avis !== true || !premiere || etoiles < r.etoiles || !(niveau > 0) || niveau % r.tousLes !== 0) return false;
    if (estNatif() && !plugin("InAppReview")) return false;
    this.noterJour();
    const v = lireAvis();
    if (v.jours < r.joursJoues || v.demandes >= r.maximum) return false;
    if (v.derniere && Date.now() - v.derniere < r.delaiJours * JOUR) return false;
    return (remplacePub || !Ads.interstitiellePrevue(niveau)) && Ads.depuisDernierePub() >= r.delaiPub * 1000;
  },

  /** Ouvre la fenêtre de notation, puis résout, qu'elle se soit affichée ou non. */
  async demander(niveau) {
    const avant = lireAvis(), t0 = Date.now();
    // noté avant d'ouvrir (l'appli peut être fermée pendant) ; sans stockage, on ne demande pas : ce serait sans limite
    if (!ecrireAvis({ ...avant, demandes: avant.demandes + 1, derniere: t0 })) return;
    let issue = "simulation";
    if (estNatif()) issue = await fenetreNative(plugin("InAppReview"));
    else await this.simulateur();
    // rien n'a été montré (hors ligne…) : la demande ne compte pas
    if (issue === "echec") ecrireAvis(avant);
    else Ads.repousser(); // pas de pub juste après
    Stats.track("avis_demande", { level: niveau, issue, ms: Date.now() - t0 });
  },
};
