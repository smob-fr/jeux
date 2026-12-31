#!/usr/bin/env node
// Ce qui fait de Mécabille un jeu publié (Chromium piloté par Playwright) : nom et accueil, niveaux qui se débloquent un par un,
// pubs croisées avec nos autres jeux, demande de note, rappel après 3 jours, démo jouable montrée dans nos autres jeux.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, dirname, join, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const NIVEAUX = require("../niveaux.js");
const JEU = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2" };
const srv = http.createServer(async (q, r) => {
  let f = q.url.split("?")[0]; if (f.endsWith("/")) f += "index.html";
  const dossier = f.startsWith("/demo/") ? join(JEU, "promo", f.slice(6)) : join(JEU, "www", f);
  try { const d = await readFile(dossier); r.writeHead(200, { "Content-Type": TYPES[extname(f)] || "application/octet-stream" }); r.end(d); }
  catch { r.writeHead(404); r.end(); }
});
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const URL_JEU = `http://127.0.0.1:${srv.address().port}/`;
let echecs = 0;
const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) echecs++; };
const b = await chromium.launch();
const errs = new Set();

/** Une page neuve, `faits` niveaux déjà réussis ; `avant` s'exécute avant le jeu. */
async function ouvrirJeu(faits, avant = () => {}) {
  const x = await b.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, reducedMotion: "reduce" }), p = await x.newPage();
  p.on("pageerror", (e) => errs.add(e.message));
  await p.addInitScript((faits) => {
    if (window !== top) return;
    localStorage.setItem("billes.v1", JSON.stringify({ schema: 4, stats: false, reussis: Object.fromEntries(faits.map((k) => [k, true])), vus: { gestes: true, retourner: true } }));
  }, faits);
  await p.addInitScript(avant);
  await p.goto(URL_JEU);
  return p;
}
const jusqua = (n) => Array.from({ length: n }, (_, i) => i + 1);
const gagner = async (p) => {
  while (await p.isVisible("#fiche")) await p.click("#f-ok");
  const n = await p.evaluate(() => __billes.niveau);
  await p.evaluate((s) => __billes.poser(s), NIVEAUX[n - 1].solution);
  await p.click("#lacher");
  await p.waitForSelector("#resultat:not([hidden])", { timeout: 15000 });
  await p.click("#r-suite");
};
const niveauLance = (p, n) => p.waitForFunction((n) => __billes.niveau === n && __billes.etat === "pose", n, { timeout: 5000 }).then(() => true, () => false);

// chaque partie a sa propre page : elles tournent ensemble
await Promise.all([
async () => { // accueil, niveaux fermés
  const p = await ouvrirJeu([1, 2, 3, 40]);                     // le 40 a été réussi pendant les essais, tout était ouvert
  ok((await p.title()) === "Mécabille" && (await p.getAttribute("#accueil h1", "aria-label")) === "Mécabille", "accueil : Mécabille");
  ok(!/1.?000/.test((await p.innerText("body")) + (await readFile(join(JEU, "jeu.json"), "utf8")).replace(/ca-app-pub[^"]*/g, "") + (await readFile(join(JEU, "www/manifest.webmanifest"), "utf8"))), "le nombre exact de niveaux n'est écrit ni sur l'accueil, ni dans les descriptions");
  ok(await p.evaluate(() => { const c = document.getElementById("vitrine"); return c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some((v) => v); }), "accueil : les billes sur leurs rampes sont dessinées");
  ok(await p.evaluate(() => document.fonts.load("700 40px Fredoka").then((f) => f.length === 1)), "police embarquée");
  await p.click("#tous");
  ok((await p.locator("#grille button:not([disabled])").count()) === 4 && (await p.getAttribute("#grille .suivant", "data-n")) === "4", "liste : les niveaux réussis et le suivant sont ouverts, pas les autres");
  await p.click("#l-suiv");
  ok((await p.locator("#grille button:not([disabled])").evaluateAll((l) => l.map((e) => e.dataset.n).join())) === "40", "un niveau déjà réussi reste ouvert, même plus loin");
  await p.context().close();
},
async () => { // pubs croisées : la troisième interstitielle montre un autre de nos jeux ; une fois fermée, le niveau suivant démarre
  const p = await ouvrirJeu(jusqua(5));
  await p.evaluate(() => { Kit.config().interstitielle = { toutesLes: 1, delaiMin: 0, aPartirDuNiveau: 1 }; localStorage.setItem("kit.autopromo", JSON.stringify({ interstitielles: 2 })); });
  await p.click("#jouer");
  await gagner(p);
  await p.waitForSelector(".kit-promo-ecran", { timeout: 4000 });
  ok(await p.locator(".kit-promo-croix").isDisabled(), "autopromotion : la croix n'est pas active au début");
  await p.frameLocator(".kit-promo-demo").locator("#stage").waitFor();
  await p.click("[data-fermer]", { timeout: 15000 });
  ok(await niveauLance(p, 7), "autopromotion fermée : le niveau suivant démarre");
  await p.context().close();
},
async () => { // demande de note : niveau 10, première fois, du premier coup et sans indice, deuxième jour de jeu
  const deuxJours = () => { if (window === top) localStorage.setItem("kit.avis.billes", JSON.stringify({ jour: "2026-01-01", jours: 1 })); };
  const sansPub = (p) => p.evaluate(() => { Kit.config().interstitielle = { toutesLes: 99 }; });
  let p = await ouvrirJeu(jusqua(9), deuxJours); await sansPub(p);
  await p.click("#jouer"); await gagner(p);
  ok(await p.waitForSelector(".kit-avis", { timeout: 3000 }).then(() => true, () => false), "note : proposée après une belle victoire au niveau 10");
  await p.click(".kit-avis button");
  ok(await niveauLance(p, 11), "note : le niveau suivant démarre ensuite");
  await p.context().close();
  p = await ouvrirJeu(jusqua(9), deuxJours); await sansPub(p);
  await p.click("#jouer");
  while (await p.isVisible("#fiche")) await p.click("#f-ok");
  await p.click("#lacher"); await p.waitForSelector("#resultat:not([hidden])"); await p.click("#r-suite"); await niveauLance(p, 10);
  await gagner(p);
  ok((await niveauLance(p, 11)) && !(await p.isVisible(".kit-avis")), "note : pas après un échec");
  await p.context().close();
},
async () => { // musique : plus basse en partie, coupée pendant les pubs, bouton des réglages
  const p = await ouvrirJeu(jusqua(5));
  const volume = (v) => p.waitForFunction((v) => __billes.musique.source && Math.abs(__billes.musique.gain.gain.value - v) < .01, v, { timeout: 5000 }).then(() => true, () => false);
  await p.click("#tous");
  ok(await volume(.4), "musique : jouée dans les menus");
  ok(await p.evaluate(() => { const s = __billes.musique.source; return s.loop && s.buffer.duration >= s.loopEnd + .4 && s.loopStart === .5; }), "musique : la boucle tient dans le fichier");
  await p.click("#grille .suivant");
  ok(await volume(.2), "musique : plus basse pendant la partie");
  await p.evaluate(() => { Kit.config().interstitielle = { toutesLes: 1, delaiMin: 0, aPartirDuNiveau: 1 }; });
  await gagner(p);
  await p.waitForSelector(".kit-pub");
  ok(await volume(0), "musique : coupée pendant la pub");
  await p.click(".kit-pub button:not([disabled])", { timeout: 15000 });
  ok(await volume(.2), "musique : de retour après la pub");
  await p.evaluate(() => { while (!document.getElementById("fiche").hidden) document.getElementById("f-ok").click(); });
  await p.click("#retour");
  ok(await volume(.4), "musique : de nouveau plus forte à l'accueil");
  await p.click("#reglages-btn");
  await p.click('.kit-interrupteur[data-act="music"]');
  ok((await volume(0)) && (await p.evaluate(() => JSON.parse(localStorage.getItem("billes.v1")).music)) === false, "musique : arrêtée dans les réglages, et le choix est gardé");
  await p.click('.kit-interrupteur[data-act="music"]');
  ok(await volume(.4), "musique : remise dans les réglages");
  await p.context().close();
},
async () => { // rappel : proposé après le niveau 5, programmé en quittant le jeu, annulé au retour (fausse appli)
  const p = await ouvrirJeu(jusqua(4), () => {
    window.__prevues = [];
    const LN = { checkPermissions: async () => ({ display: "granted" }), requestPermissions: async () => ({ display: "granted" }), createChannel: async () => {},
      getPending: async () => ({ notifications: __prevues }), cancel: async () => { __prevues = []; }, schedule: async ({ notifications }) => { __prevues = notifications; } };
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { LocalNotifications: LN } };
  });
  const cacher = (v) => p.evaluate(async (v) => { Object.defineProperty(document, "hidden", { value: v, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); await new Promise((r) => setTimeout(r, 200)); return __prevues; }, v);
  ok((await cacher(true)).length === 0, "rappel : rien sans l'accord du joueur");
  await cacher(false);
  await p.click("#jouer"); await gagner(p);
  await p.click('#kit-fenetre [data-act="yes"]');
  ok(await niveauLance(p, 6), "rappel : proposé après le niveau 5, puis le niveau suivant démarre");
  const l = await cacher(true), jours = l.length ? (new Date(l[0].schedule.at) - Date.now()) / 864e5 : 0;
  ok(l.length === 1 && jours > 2.9 && jours < 3.7 && l[0].body.includes("niveau 6"), "rappel : un seul, 3 jours après");
  ok((await cacher(false)).length === 0, "rappel : annulé au retour du joueur");
  await p.context().close();
},
async () => { // la démo jouable montrée dans nos autres jeux, en portrait et en paysage
  for (const [width, height] of [[360, 640], [740, 360]]) {
    const x = await b.newContext({ viewport: { width, height }, hasTouch: true }), p = await x.newPage();
    p.on("pageerror", (e) => errs.add(e.message));
    await p.goto(URL_JEU + "demo/demo.html");
    const [cx, cy] = await p.evaluate(() => test.bon());
    await p.touchscreen.tap(cx, cy);
    ok(await p.waitForSelector("#end.show", { timeout: 25000 }).then(() => true, () => false), `démo jouable : gagnée en posant la rampe (${width} × ${height})`);
    await x.close();
  }
},
].map((f) => f().catch((e) => ok(false, e.message))));
ok(!errs.size, "aucune erreur JavaScript" + (errs.size ? " : " + [...errs].join(" | ") : ""));
await b.close(); srv.close();
process.exit(echecs ? 1 : 0);
