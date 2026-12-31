// Tests du kit : règles des publicités, boutique, notifications (navigateur simulé ou appli simulée).
import { test, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import { configurer } from "../config.js";
import { Ads, REGLES_INTERSTITIELLE, RECHARGE_PUBS_S, TEXTES_VIDEO } from "../ads.js";
import { Store } from "../store.js";
import { Notify, horsHeuresCalmes, rappelsStandard } from "../notify.js";

const JEU = {
  id: "essai", nom: "Essai", version: "1.0",
  admob: { test: true, android: { appli: "a", banniere: "b", interstitielle: "i", recompensee: "r" } },
  revenuecat: { android: "", ios: "", droitSansPub: "no_ads" },
  produits: [
    { id: "essai_noads", type: "noads", titre: "Sans pub", prix: "3,99 €", description: "…" },
    { id: "essai_lot", type: "consumable", titre: "Lot", prix: "0,99 €", description: "…", contenu: { a: 1 } },
  ],
};

let pubs;
beforeEach(() => {
  delete globalThis.Capacitor;
  configurer(JEU);
  Ads._reinitialiser();
  Store._reinitialiser();
  pubs = [];
  Ads.simulateur = { pub: async (o) => { pubs.push(o.title); return true; }, banniere: () => {} };
});

test("interstitielle : pas avant le niveau 3, puis une partie sur 2 (après les niveaux 3, 5, 7…)", async () => {
  mock.timers.enable({ apis: ["Date"], now: 1e12 });
  try {
    await Ads.init();
    const suite = [];
    for (let n = 1; n <= 9; n++) { suite.push(await Ads.maybeInterstitial(n)); mock.timers.tick(3 * 60e3); }
    assert.deepEqual(suite, [false, false, true, false, true, false, true, false, true]);
  } finally { mock.timers.reset(); }
  assert.equal(pubs.length, 4);
});

test("interstitielle : jamais deux en moins de 2 minutes, ni juste après une vidéo récompensée", async () => {
  mock.timers.enable({ apis: ["Date"], now: 1e12 });
  try {
    await Ads.init();
    for (let i = 0; i < 3; i++) await Ads.maybeInterstitial(10);
    assert.equal(pubs.length, 1);
    for (let i = 0; i < 6; i++) await Ads.maybeInterstitial(10);
    assert.equal(pubs.length, 1, "délai de 2 minutes");
    mock.timers.tick(REGLES_INTERSTITIELLE.delaiMin * 1000);
    await Ads.maybeInterstitial(10);
    assert.equal(pubs.length, 2, "après 2 minutes, la partie suivante peut en avoir une");
    mock.timers.tick(10 * 60e3);
    assert.equal(await Ads.rewarded(), true);
    for (let i = 0; i < 3; i++) await Ads.maybeInterstitial(10);
    assert.deepEqual(pubs, ["Pub interstitielle", "Pub interstitielle", "Pub récompensée"], "pas d'interstitielle juste après la vidéo");
  } finally { mock.timers.reset(); }
});

test("interstitielle : jeu.json peut adoucir les règles", async () => {
  configurer({ ...JEU, interstitielle: { toutesLes: 5, aPartirDuNiveau: 10 } });
  await Ads.init();
  for (let i = 0; i < 6; i++) await Ads.maybeInterstitial(9);
  assert.equal(pubs.length, 0, "rien avant le niveau 10, mais les parties comptent");
  await Ads.maybeInterstitial(10);
  assert.equal(pubs.length, 1, "6 parties déjà jouées : pub dès la fin du niveau 10");
});

test("interstitielle : le compte des parties et le délai continuent d'un lancement à l'autre", async () => {
  const m = new Map();
  globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  configurer({ ...JEU, interstitielle: { toutesLes: 3 } });   // configurer() garde les réglages du test précédent
  mock.timers.enable({ apis: ["Date"], now: 1e12 });
  try {
    await Ads.init();
    for (let i = 0; i < 2; i++) assert.equal(await Ads.maybeInterstitial(10), false);
    Ads._reinitialiser();   // l'appli est relancée
    await Ads.init();
    assert.equal(await Ads.maybeInterstitial(10), true, "3e partie, même après la relance");
    Ads._reinitialiser();
    await Ads.init();
    for (let i = 0; i < 3; i++) await Ads.maybeInterstitial(10);
    assert.equal(pubs.length, 1, "le délai de 2 minutes survit aussi à la relance");
    m.set("kit.pubs.essai", "{pas du json");
    Ads._reinitialiser();
    await Ads.init();
    mock.timers.tick(REGLES_INTERSTITIELLE.delaiMin * 1000);
    for (let i = 0; i < 3; i++) await Ads.maybeInterstitial(10);
    assert.equal(pubs.length, 2, "stockage illisible : on repart de zéro sans planter");
  } finally { mock.timers.reset(); delete globalThis.localStorage; }
});

test("« Sans pub » coupe bannière et interstitielles, pas les vidéos récompensées", async () => {
  const bannieres = [];
  Ads.simulateur.banniere = (v) => bannieres.push(v);
  await Ads.init();
  Ads.setRemoveAds(true);
  await Ads.showBanner();
  for (let i = 0; i < 6; i++) await Ads.maybeInterstitial(10);
  assert.equal(pubs.length, 0);
  assert.ok(!bannieres.includes(true));
  assert.equal(await Ads.rewarded(), true);
});

test("boutique : catalogue de jeu.json, achat simulé, « Sans pub » signalé", async () => {
  let sansPub = false;
  Store.simulateur = { paiement: async (p) => p.id !== "refuse" };
  await Store.init((v) => (sansPub = v));
  assert.equal(Store.available, true);
  assert.deepEqual(Store.products.map((p) => p.id), ["essai_noads", "essai_lot"]);
  assert.equal(Store.priceOf(Store.product("essai_lot")), "0,99 €");
  assert.deepEqual(await Store.buy(Store.product("essai_lot")), { ok: true, cancelled: false });
  assert.equal(sansPub, false);
  await Store.buy(Store.product("essai_noads"));
  assert.equal(sansPub, true);
});

test("boutique (appli) : clés RevenueCat de jeu.json, prix du store, restauration", async () => {
  const appels = [];
  const Purchases = {
    configure: async (o) => appels.push(["configure", o.apiKey]),
    getCustomerInfo: async () => ({ customerInfo: { entitlements: { active: {} } } }),
    getProducts: async ({ productIdentifiers }) => ({ products: productIdentifiers.map((id) => ({ identifier: id, priceString: "1,09 €" })) }),
    purchaseStoreProduct: async () => ({ customerInfo: { entitlements: { active: { no_ads: {} } } } }),
    restorePurchases: async () => ({ customerInfo: { entitlements: { active: { no_ads: {} } } } }),
  };
  globalThis.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { Purchases } };
  configurer({ ...JEU, revenuecat: { android: "goog_cle", ios: "appl_cle", droitSansPub: "no_ads" } });
  let sansPub = false;
  await Store.init((v) => (sansPub = v));
  assert.deepEqual(appels[0], ["configure", "goog_cle"]);
  assert.equal(Store.priceOf(Store.product("essai_lot")), "1,09 €");
  assert.deepEqual(await Store.buy(Store.product("essai_noads")), { ok: true });
  assert.equal(sansPub, true);
  assert.deepEqual(await Store.restore(), { ok: true, noAds: true });
});

test("notifications : jamais entre 21 h et 9 h", () => {
  assert.equal(horsHeuresCalmes(new Date(2026, 10, 12, 22, 15)).getTime(), new Date(2026, 10, 13, 9, 30).getTime());
  assert.equal(horsHeuresCalmes(new Date(2026, 10, 12, 3, 0)).getTime(), new Date(2026, 10, 12, 9, 30).getTime());
  assert.equal(horsHeuresCalmes(new Date(2026, 10, 12, 18, 0)).getTime(), new Date(2026, 10, 12, 18, 0).getTime());
});

test("notifications : rappels habituels (vies, cadeau à 18 h, retour après 3 jours)", () => {
  const maintenant = new Date(2026, 10, 12, 10, 0).getTime();
  const l = rappelsStandard({ livesFullAt: maintenant + 3600e3, giftOpenedToday: false }, {}, maintenant);
  assert.deepEqual(l.map((n) => n.id), [101, 102, 103]);
  assert.equal(l[1].quand.getHours(), 18);
  assert.equal(l[1].quand.getDate(), 12);
  assert.match(l[2].titre, /Essai/);
  const l2 = rappelsStandard({ livesFullAt: null, giftOpenedToday: true }, { cadeau: { titre: "T", texte: "X" } }, maintenant);
  assert.deepEqual(l2.map((n) => n.id), [102, 103]);
  assert.equal(l2[0].quand.getDate(), 13, "cadeau déjà ouvert : rappel le lendemain");
  assert.equal(l2[0].titre, "T");
});

test("notifications (appli) : programmées hors heures calmes, passées ignorées, annulées au retour", async () => {
  const prevues = [];
  const LocalNotifications = {
    checkPermissions: async () => ({ display: "granted" }),
    getPending: async () => ({ notifications: prevues.map((n) => ({ id: n.id })) }),
    cancel: async ({ notifications }) => { for (const { id } of notifications) prevues.splice(prevues.findIndex((n) => n.id === id), 1); },
    schedule: async ({ notifications }) => prevues.push(...notifications),
  };
  globalThis.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { LocalNotifications } };
  assert.equal(Notify.supported, true);
  const nuit = new Date(Date.now() + 2 * 864e5); nuit.setHours(23, 0, 0, 0);
  const res = await Notify.schedule([
    { id: 1, titre: "a", texte: "b", quand: nuit },
    { id: 2, titre: "a", texte: "b", quand: Date.now() - 1000 },
  ]);
  assert.deepEqual(res.map((n) => n.id), [1]);
  assert.equal(prevues[0].schedule.at.getHours(), 9);
  assert.equal(prevues[0].channelId, "rappels");
  await Notify.cancelAll();
  assert.equal(prevues.length, 0);
  await Notify.schedule([{ id: 3, titre: "a", texte: "b", quand: nuit }], { enabled: false });
  assert.equal(prevues.length, 0, "rappels désactivés : rien n'est programmé");
});

test("notifications (navigateur) : non disponibles, sans erreur", async () => {
  assert.equal(Notify.supported, false);
  assert.equal(await Notify.permission(), "unsupported");
  assert.deepEqual(await Notify.schedule([{ id: 1, quand: Date.now() + 864e5 }]), []);
});

/* ---------- Autopromotion ---------- */
const AUTRES = [
  { id: "a", nom: "Jeu A", accroche: "…", icone: "", web: "https://exemple/a/", android: "", ios: "" },
  { id: "b", nom: "Jeu B", accroche: "…", icone: "", web: "https://exemple/b/", android: "https://play/b", ios: "" },
];
function avecStockage() {
  const m = new Map();
  globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

test("autopromo : une interstitielle sur 3 montre un autre jeu de l'équipe, à tour de rôle", async () => {
  avecStockage();
  configurer({ ...JEU, interstitielle: { toutesLes: 3, delaiMin: 0 }, autopromo: { jeux: AUTRES } });
  const vus = [];
  Ads.ecranPromo = async (j) => { vus.push(j.id); return false; };
  try {
    await Ads.init();
    for (let i = 0; i < 18; i++) await Ads.maybeInterstitial(10);   // 6 interstitielles
    assert.deepEqual(vus, ["a", "b"], "la 3e et la 6e sont des fiches de nos jeux, à tour de rôle");
    assert.equal(pubs.length, 4, "les autres sont des pubs de la régie");
  } finally { Ads.ecranPromo = null; delete globalThis.localStorage; }
});

test("autopromo : un jeu déjà découvert n'est plus proposé ; plus rien à proposer = pub normale", async () => {
  avecStockage();
  configurer({ ...JEU, interstitielle: { toutesLes: 3, delaiMin: 0 }, autopromo: { toutesLes: 1, jeux: AUTRES } });
  const vus = [];
  Ads.ecranPromo = async (j) => { vus.push(j.id); return true; };   // le joueur clique « Découvrir »
  globalThis.open = () => {};
  try {
    await Ads.init();
    for (let i = 0; i < 9; i++) await Ads.maybeInterstitial(10);
    assert.deepEqual(vus, ["a", "b"]);
    assert.equal(pubs.length, 1, "après les deux clics, retour aux pubs de la régie");
  } finally { Ads.ecranPromo = null; delete globalThis.localStorage; delete globalThis.open; }
});

test("autopromo : le compte continue d'un lancement à l'autre", async () => {
  avecStockage();
  configurer({ ...JEU, interstitielle: { toutesLes: 3, delaiMin: 0 }, autopromo: { jeux: AUTRES } });
  const vus = [];
  Ads.ecranPromo = async (j) => { vus.push(j.id); return false; };
  try {
    for (let lancement = 0; lancement < 3; lancement++) {
      Ads._reinitialiser();
      await Ads.init();
      for (let i = 0; i < 3; i++) await Ads.maybeInterstitial(10);   // 1 interstitielle par lancement
    }
    assert.deepEqual(vus, ["a"]);
    assert.equal(pubs.length, 2);
  } finally { Ads.ecranPromo = null; delete globalThis.localStorage; }
});

test("autopromo : un écran en panne ne bloque pas la suite du jeu", async () => {
  avecStockage();
  configurer({ ...JEU, interstitielle: { toutesLes: 3, delaiMin: 0 }, autopromo: { toutesLes: 1, jeux: AUTRES } });
  Ads.ecranPromo = async () => { throw new Error("panne"); };
  try {
    await Ads.init();
    for (let i = 0; i < 2; i++) await Ads.maybeInterstitial(10);
    assert.equal(await Ads.maybeInterstitial(10), true);
  } finally { Ads.ecranPromo = null; delete globalThis.localStorage; }
});

test("autopromo : rien avec « Sans pub », et dans l'appli seulement les jeux publiés sur ce store", async () => {
  avecStockage();
  configurer({ ...JEU, interstitielle: { toutesLes: 3, delaiMin: 0 }, autopromo: { toutesLes: 1, jeux: AUTRES } });
  const vus = [];
  Ads.ecranPromo = async (j) => { vus.push(j.id); return false; };
  try {
    await Ads.init();
    Ads.setRemoveAds(true);
    for (let i = 0; i < 6; i++) await Ads.maybeInterstitial(10);
    assert.deepEqual(vus, [], "Sans pub : ni régie ni autopromo");
  } finally { Ads.ecranPromo = null; delete globalThis.localStorage; }
});

// écoutes d'une pub en cours (pas celles des bannières, posées une fois pour toutes à l'initialisation)
const ecoutesActives = (e) => Object.entries(e).filter(([k]) => k !== "prepares" && !k.startsWith("banner")).flatMap(([, v]) => v).length;

/** Plugin AdMob simulé, comme dans l'appli : `show` décide de ce que fait showRewardVideoAd(). */
function admobNatif(show, montrerInter = async () => {}, { charger = async () => {}, consentement = true } = {}) {
  const ecoutes = {};
  const prepares = [];
  const AdMob = {
    prepares,
    showInterstitial: () => montrerInter(emettre),
    initialize: async () => {},
    requestConsentInfo: async () => ({ status: "OBTAINED", canRequestAds: consentement }),
    prepareInterstitial: async () => { prepares.push("interstitielle"); return charger("interstitielle"); },
    prepareRewardVideoAd: async () => { prepares.push("recompensee"); return charger("recompensee"); },
    showBanner: async () => { prepares.push("banniere"); },
    hideBanner: async () => {},
    addListener: (nom, f) => { (ecoutes[nom] ||= []).push(f); return Promise.resolve({ remove: async () => { ecoutes[nom] = ecoutes[nom].filter((g) => g !== f); } }); },
    showRewardVideoAd: () => show(emettre),
  };
  const emettre = (nom) => (ecoutes[nom] || []).forEach((f) => f({}));
  globalThis.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { AdMob } };
  ecoutes.prepares = prepares;
  return ecoutes;
}

test("vidéo récompensée (appli) : regardée jusqu'au bout", async () => {
  admobNatif(async () => ({ type: "coins", amount: 1 }));
  await Ads.init();
  assert.equal(await Ads.rewarded(), true);
});

test("vidéo récompensée (appli) : fermée avant la fin, le jeu n'attend pas pour toujours", async () => {
  // Plugin AdMob jusqu'à la 8.4 : la promesse n'est tenue qu'à la récompense, la fermeture ne donne qu'un événement.
  const ecoutes = admobNatif((emettre) => { setTimeout(() => emettre("onRewardedVideoAdDismissed"), 10); return new Promise(() => {}); });
  await Ads.init();
  assert.equal(await Ads.rewarded(), false);
  assert.equal(ecoutesActives(ecoutes), 0, "les écoutes sont retirées");
});

test("vidéo récompensée (appli) : récompense puis fermeture, sans réponse du plugin", async () => {
  admobNatif((emettre) => { setTimeout(() => { emettre("onRewardedVideoAdReward"); emettre("onRewardedVideoAdDismissed"); }, 10); return new Promise(() => {}); });
  await Ads.init();
  assert.equal(await Ads.rewarded(), true);
});

test("vidéo récompensée (appli) : refus du plugin (fermée, pas prête) ou échec d'affichage", async () => {
  admobNatif(() => Promise.reject(new Error("REWARDED_AD_CANCELLED")));
  await Ads.init();
  assert.equal(await Ads.rewarded(), false);
  Ads._reinitialiser();
  admobNatif((emettre) => { setTimeout(() => emettre("onRewardedVideoAdFailedToShow"), 10); return new Promise(() => {}); });
  await Ads.init();
  assert.equal(await Ads.rewarded(), false);
});

/** Interstitielle native : les 3 premières parties à partir du niveau 4, la 3ᵉ déclenche la pub. */
async function interstitielleNative(montrer, { delai } = {}) {
  const ecoutes = admobNatif(async () => true, montrer);
  if (delai) Ads.delaiSecoursInterstitielle = delai;
  await Ads.init();
  await Ads.maybeInterstitial(10);
  await Ads.maybeInterstitial(10);
  return { ecoutes, attente: Ads.maybeInterstitial(10) };
}

test("interstitielle (appli) : le jeu attend la fermeture de la pub, puis prépare la suivante", async () => {
  let fermer;
  const { ecoutes, attente } = await interstitielleNative(async (emettre) => { fermer = () => emettre("interstitialAdDismissed"); });
  const avant = ecoutes.prepares.length;
  let fini = false;
  attente.then(() => (fini = true));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(fini, false, "le jeu ne doit pas reprendre tant que la pub est à l'écran");
  assert.equal(ecoutes.prepares.length, avant, "pas de nouvelle pub préparée pendant l'affichage");
  fermer();
  assert.equal(await attente, true);
  assert.equal(ecoutes.prepares.at(-1), "interstitielle", "la suivante est préparée après la fermeture");
  assert.equal(ecoutesActives(ecoutes), 0, "les écoutes sont retirées");
});

test("interstitielle (appli) : fermeture jamais signalée, le jeu repart après le délai de secours", async () => {
  try {
    const { ecoutes, attente } = await interstitielleNative(async () => {}, { delai: 40 });
    assert.equal(await attente, true);
    assert.equal(ecoutesActives(ecoutes), 0);
  } finally { Ads.delaiSecoursInterstitielle = 90000; }
});

test("interstitielle (appli) : pub pas prête ou échec d'affichage, le jeu n'attend pas", async () => {
  const debut = Date.now();
  let r = await interstitielleNative(() => Promise.reject(new Error("No Interstitial can be shown")));
  assert.equal(await r.attente, false, "rien à montrer (pas d'autopromo configurée)");
  Ads._reinitialiser();
  r = await interstitielleNative(async (emettre) => { setTimeout(() => emettre("interstitialAdFailedToShow"), 10); });
  assert.equal(await r.attente, false);
  assert.ok(Date.now() - debut < 2000, "pas d'attente du délai de secours");
});

/* ---------- Pubs que la régie n'a pas pu fournir (décembre 2026 : Ça Roule et Max, une pub sur deux) ---------- */

test("vidéo récompensée (appli) : pas de vidéo chez la régie, message au joueur, raison notée, nouvel essai plus tard", async () => {
  const messages = [];
  const ecoutes = admobNatif(async () => true, undefined, { charger: async () => { throw new Error("No fill"); } });
  Ads.messageVideo = (t) => { messages.push(t); return () => {}; };
  Ads.attenteVideo = 50;
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    await Ads.init();
    const essais = () => ecoutes.prepares.filter((q) => q === "recompensee").length;
    assert.equal(essais(), 1, "préparée au lancement");
    const attente = Ads.rewarded("essai");
    mock.timers.tick(400);
    assert.equal(await attente, false, "pas de récompense sans vidéo");
    assert.deepEqual(messages, [TEXTES_VIDEO.chargement, TEXTES_VIDEO.indisponible]);
    const avant = essais();   // 2 échecs (au lancement, puis à la demande) : le 2ᵉ délai
    mock.timers.tick(RECHARGE_PUBS_S[1] * 1000);
    await new Promise((r) => setImmediate(r));
    assert.ok(essais() > avant, "redemandée après le premier délai");
  } finally { mock.timers.reset(); Ads.messageVideo = null; Ads.attenteVideo = 3000; }
});

test("vidéo récompensée (appli) : vidéo arrivée pendant l'attente, elle passe", async () => {
  let pret;
  admobNatif(async () => true, undefined, { charger: (q) => (q === "recompensee" ? new Promise((r) => (pret = r)) : undefined) });
  Ads.messageVideo = null;
  await Ads.init();
  const attente = Ads.rewarded("essai");
  setTimeout(() => pret(), 20);
  assert.equal(await attente, true);
});

test("vidéo récompensée (appli) : sans consentement, pas de demande à la régie, message au joueur", async () => {
  const messages = [];
  const ecoutes = admobNatif(async () => true, undefined, { consentement: false });
  Ads.messageVideo = (t) => messages.push(t);
  try {
    await Ads.init();
    assert.equal(await Ads.rewarded(), false);
    assert.deepEqual(ecoutes.prepares, []);
    assert.deepEqual(messages, [TEXTES_VIDEO.indisponible]);
  } finally { Ads.messageVideo = null; }
});

test("interstitielle (appli) : pas de pub prête, on ne la montre pas et on en redemande une", async () => {
  let montree = false;
  const ecoutes = admobNatif(async () => true, async () => { montree = true; }, { charger: async (q) => { if (q === "interstitielle") throw new Error("No fill"); } });
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    await Ads.init();
    const attente = (async () => { for (let i = 0; i < 3; i++) await Ads.maybeInterstitial(10); })();
    await new Promise((r) => setImmediate(r));
    mock.timers.tick(10);
    await attente;
    assert.equal(montree, false, "showInterstitial jamais appelé sans pub prête");
    mock.timers.tick(RECHARGE_PUBS_S[0] * 1000);
    await new Promise((r) => setImmediate(r));
    assert.equal(ecoutes.prepares.filter((q) => q === "interstitielle").length, 2, "nouvelle demande à la régie");
  } finally { mock.timers.reset(); }
});

test("bannière (appli) : pas remplie, redemandée plus tard tant qu'elle est voulue", async () => {
  const ecoutes = admobNatif(async () => true);
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    await Ads.init();
    await Ads.showBanner();
    const n = () => ecoutes.prepares.filter((q) => q === "banniere").length;
    assert.equal(n(), 1);
    ecoutes.bannerAdFailedToLoad.forEach((f) => f({}));
    mock.timers.tick(RECHARGE_PUBS_S[0] * 1000);
    await new Promise((r) => setImmediate(r));
    assert.equal(n(), 2, "redemandée");
    await Ads.hideBanner();
    ecoutes.bannerAdFailedToLoad.forEach((f) => f({}));
    mock.timers.tick(RECHARGE_PUBS_S[1] * 1000);
    await new Promise((r) => setImmediate(r));
    assert.equal(n(), 2, "plus redemandée une fois cachée");
  } finally { mock.timers.reset(); }
});
