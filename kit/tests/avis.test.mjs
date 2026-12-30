// Tests de kit/avis.js : quand demander une note, limites, et jamais de jeu bloqué.
import { test, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { configurer } from "../config.js";
import { Ads } from "../ads.js";
import { Avis } from "../avis.js";
import { lireJeu, KIT } from "../outils/installer.mjs";

const JEU = { id: "essai", nom: "Essai", version: "1.0", avis: true, stores: { android: "https://play/essai", ios: "" }, admob: { test: true } };
const JOUR = 24 * 3600e3, BELLE = { niveau: 10, etoiles: 3, premiere: true };
let memoire, montrees;
const etat = () => JSON.parse(memoire.get("kit.avis.essai") || "{}");

beforeEach(() => {
  mock.timers.enable({ apis: ["Date", "setTimeout"], now: Date.UTC(2027, 0, 10, 12) });
  memoire = new Map();
  globalThis.localStorage = { getItem: (k) => memoire.get(k) ?? null, setItem: (k, v) => memoire.set(k, String(v)), removeItem: (k) => memoire.delete(k) };
  delete globalThis.Capacitor;
  configurer(JEU);
  Ads._reinitialiser();
  montrees = 0;
  Avis.simulateur = async () => { montrees++; };
});
afterEach(() => { mock.timers.reset(); delete globalThis.localStorage; delete globalThis.Capacitor; delete globalThis.document; });
/** Le joueur a déjà joué hier. */
const deuxJours = () => { Avis.noterJour(); mock.timers.tick(JOUR); };
const appli = (requestReview) => { globalThis.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { InAppReview: { requestReview } } }; };

test("avis : seulement niveau 10, 20…, 3 étoiles, première victoire, 2 jours de jeu", () => {
  assert.equal(Avis.doitDemander(BELLE), false, "premier jour");
  Avis.noterJour();
  assert.equal(etat().jours, 1, "un jour ne compte qu'une fois");
  mock.timers.tick(JOUR);
  assert.equal(Avis.doitDemander(BELLE), true);
  assert.equal(Avis.doitDemander({ ...BELLE, niveau: 20 }), true);
  for (const non of [{ niveau: 11 }, { niveau: 0 }, { etoiles: 2 }, { premiere: false }]) assert.equal(Avis.doitDemander({ ...BELLE, ...non }), false, JSON.stringify(non));
});

test("avis : au plus 3 demandes, à 60 jours d'écart", async () => {
  deuxJours();
  for (let i = 1; i <= 3; i++) {
    assert.equal(Avis.doitDemander(BELLE), true, `demande ${i}`);
    await Avis.demander(10);
    mock.timers.tick(59 * JOUR);
    assert.equal(Avis.doitDemander(BELLE), false, "trop tôt");
    mock.timers.tick(2 * JOUR);
  }
  assert.equal(Avis.doitDemander(BELLE), false, "jamais une quatrième");
  assert.equal(montrees, 3);
});

test("avis : pas quand une interstitielle va suivre, ni pub juste après", async () => {
  deuxJours();
  Ads.simulateur = { pub: async () => true, banniere: () => {} };
  await Ads.init();
  assert.equal(Avis.doitDemander(BELLE), true, "première partie : pas de pub prévue");
  await Ads.maybeInterstitial(9);
  assert.equal(Ads.interstitiellePrevue(10), true);
  mock.timers.tick(1);
  assert.equal(Avis.doitDemander(BELLE), false);
  await Avis.demander(10);
  assert.equal(await Ads.maybeInterstitial(10), false, "pas de pub juste après la demande");
  mock.timers.tick(121e3);
  assert.equal(await Ads.maybeInterstitial(11), true, "les pubs reprennent ensuite");
});

test("avis : pas juste après une vidéo récompensée", async () => {
  deuxJours();
  Ads.simulateur = { pub: async () => true, banniere: () => {} };
  await Ads.init();
  await Ads.rewarded();
  mock.timers.tick(10e3);
  assert.equal(Avis.doitDemander(BELLE), false);
  mock.timers.tick(30e3);
  assert.equal(Avis.doitDemander(BELLE), true);
});

test("avis : jeu sans « avis » dans jeu.json, ou appli sans le plugin : rien", () => {
  deuxJours();
  globalThis.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: {} };
  assert.equal(Avis.doitDemander(BELLE), false);
  delete globalThis.Capacitor;
  configurer({ ...JEU, avis: undefined });
  assert.equal(Avis.doitDemander(BELLE), false);
  assert.equal(Avis.lien, "");
});

test("avis : dans l'appli, un échec ne compte pas ; une réponse compte", async () => {
  deuxJours();
  appli(async () => { throw new Error("hors ligne"); });
  await Avis.demander(10);
  assert.equal(etat().demandes, 0);
  appli(async () => {});
  await Avis.demander(10);
  assert.equal(etat().demandes, 1);
});

test("avis : plugin muet, le jeu reprend au premier toucher ou après le délai", async () => {
  deuxJours();
  appli(() => new Promise(() => {}));
  let toucher = null;
  globalThis.document = { addEventListener: (n, f) => { if (n === "pointerdown") toucher = f; }, removeEventListener: () => { toucher = null; } };
  let p = Avis.demander(10), fini = false;
  p.then(() => { fini = true; });
  mock.timers.tick(1000);
  toucher();
  await new Promise((r) => setImmediate(r));
  assert.equal(fini, false, "un toucher impatient ne fait pas repartir le jeu avant la fenêtre");
  mock.timers.tick(Avis.delaiToucher);
  toucher();
  await p;
  assert.equal(toucher, null, "écouteur retiré");
  p = Avis.demander(10);
  mock.timers.tick(Avis.delaiSecours);
  await p;
});

test("avis : stockage impossible, pas de demande (elle serait sans limite)", async () => {
  globalThis.localStorage.setItem = () => { throw new Error("plein"); };
  await Avis.demander(10);
  assert.equal(montrees, 0);
});

test("avis : lien Google Play de Mélo Pop et de Ça Roule, pas de demande dans Max", () => {
  for (const [d, id] of [["melopop", "melopop"], ["ca-roule", "caroule"]]) {
    configurer(lireJeu(join(KIT, "../jeux", d)));
    assert.equal(Avis.lien, `https://play.google.com/store/apps/details?id=fr.smob.${id}`);
  }
  configurer({ avis: undefined, ...lireJeu(join(KIT, "../jeux/max")) }); // configurer() garde les anciens champs
  assert.equal(Avis.lien, "");
});
