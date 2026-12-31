#!/usr/bin/env node
// Test de bout en bout (Chromium piloté par Playwright) : tutoriel, les niveaux 1 à 19 joués au doigt avec leur
// solution, puis un niveau par élément et par taille de plateau ; un échec, les pièces tournées et retirées, l'indice,
// la boutique, les pubs (simulées), la liste des niveaux, la sauvegarde et son passage aux nouveaux niveaux. Code de sortie 1 en cas d'échec.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, dirname, join, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch {
  console.error("Playwright est introuvable. Une seule fois, à la racine du dépôt : npm install && npx playwright install chromium");
  process.exit(2);
}
const NIVEAUX = require("../niveaux.js");
const B = require("../moteur.js");
const WWW = resolve(dirname(fileURLToPath(import.meta.url)), "..", "www");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css" };
const srv = http.createServer(async (q, r) => {
  let f = q.url.split("?")[0]; if (f.endsWith("/")) f += "index.html";
  try { const d = await readFile(join(WWW, f)); r.writeHead(200, { "Content-Type": TYPES[extname(f)] || "application/octet-stream" }); r.end(d); }
  catch { r.writeHead(404); r.end(); }
});
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
let echecs = 0;
const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) echecs++; };

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 360, height: 640 }, hasTouch: true, reducedMotion: "reduce" });
const errs = [];
p.on("pageerror", (e) => errs.push(e.message));
await p.addInitScript(() => {
  window.__pubs = { inter: 0, video: 0 };
  // pubs simulées sans attente : on compte seulement
  addEventListener("DOMContentLoaded", () => { Kit.Ads.simulateur.pub = async ({ closable }) => { __pubs[closable ? "video" : "inter"]++; return true; }; });
});
await p.goto(`http://127.0.0.1:${srv.address().port}/`);
const toucher = async (x, y) => { const c = await p.evaluate(([x, y]) => __billes.centre(x, y), [x, y]); await p.mouse.click(c.x, c.y); };
const nb = () => p.evaluate(() => __billes.pieces.length);
const resultat = async () => { await p.waitForSelector("#resultat:not([hidden])", { timeout: 15000 }); return p.textContent("#r-titre"); };

const session = await p.context().newCDPSession(p);
const glisser = async (a, z) => {
  const envoyer = (type, pts) => session.send("Input.dispatchTouchEvent", { type, touchPoints: pts });
  await envoyer("touchStart", [a]);
  for (let k = 1; k <= 8; k++) await envoyer("touchMove", [{ x: a.x + (z.x - a.x) * k / 8, y: a.y + (z.y - a.y) * k / 8 }]);
  await envoyer("touchEnd", []);
};
// glisse la rampe de la réserve : le doigt reste sous la case visée, la pièce se tient au-dessus
const glisserRampe = async (x, y) => {
  const r = await p.locator('.piece[data-type="rampe"]').boundingBox();
  const c = await p.evaluate(([x, y]) => [__billes.centre(x, y), __billes.centre(x, y + 1)], [x, y]);
  await glisser({ x: r.x + r.width / 2, y: r.y + r.height / 2 }, { x: c[0].x, y: c[0].y + (c[1].y - c[0].y) * .8 });
  await p.waitForTimeout(150);
};
const fermerFiches = async () => {
  let vues = 0; while (await p.isVisible("#fiche")) { await p.click("#f-ok"); vues++; }
  if (await p.isVisible("#kit-fenetre.open")) { await p.click('#kit-fenetre [data-act="close"]'); await p.waitForSelector("#kit-fenetre.open", { state: "detached" }).catch(() => {}); await p.waitForTimeout(300); }
  return vues;
};
// la pièce tenue reste au-dessus du doigt
const deplacer = async (de, vers) => {
  const c = await p.evaluate(([de, [x, y]]) => [__billes.centre(...de), __billes.centre(x, y), __billes.centre(x, y + 1)], [de, vers]);
  await glisser(c[0], { x: c[1].x, y: c[1].y + (c[2].y - c[1].y) * .8 });
  await p.waitForTimeout(150);
};
const ordre = () => p.evaluate(() => __billes.ordre);
// à toi l'ordre : toucher une bille en haut échange son tour avec la suivante
const ordonner = async (n) => {
  for (let k = 0; k < 6; k++) {
    const o = await ordre(), i = n.ordre.findIndex((c, j) => c !== o[j]);
    if (i < 0) return;
    await toucher(n[o[i]].depart, -1);
  }
};
const reparer = async (n) => {
  for (const [j, s] of n.solution.entries()) {
    const o = n.poses[j];
    if (o.x !== s.x || o.y !== s.y) await deplacer([o.x, o.y], [s.x, s.y]);
    if (o.d !== s.d) await toucher(s.x, s.y);
  }
};
const poser = async (n, glisse) => {
  if (n.repare) return reparer(n);
  if (n.choix) await ordonner(n);
  if (n.poses) {                                                      // tout est posé : toucher une pièce la retourne
    for (const [j, s] of n.solution.entries()) if (n.poses[j].d !== s.d) await toucher(s.x, s.y);
    return;
  }
  for (const s of n.solution) {
    if (glisse) { await glisserRampe(s.x, s.y); continue; }          // geste 1 : glisser
    await p.click(`.piece[data-type="${s.type}"]`);                    // geste 2 : toucher la pièce, puis la case
    await toucher(s.x, s.y);
    if (s.d === -1) await toucher(s.x, s.y);
  }
};

ok(await p.isVisible("#kit-banniere-simulee"), "accueil : bannière (simulée)");
await p.click("#tous");
const statut = JSON.parse(await readFile(resolve(WWW, "..", "jeu.json"), "utf8")).statut;
const ouverts = statut === "production" ? 1 : 20;      // en développement, tous les niveaux sont ouverts
ok((await p.locator("#grille button:not([disabled])").count()) === ouverts && (await p.locator("#grille button").count()) === 20, `liste : 20 niveaux par page, ${ouverts} ouvert(s) (${statut})`);
ok((await p.textContent("#l-page")) === `1 / ${NIVEAUX.length / 20}`, `liste : ${NIVEAUX.length / 20} pages`);
ok((await p.locator("#grille button.ferme svg").count()) === 20 - ouverts, "liste : un cadenas sur les niveaux fermés");
ok((await p.locator("#centaines button").count()) === NIVEAUX.length / 100, "liste : une pastille par centaine");
await p.click("#centaines button:nth-child(5)");
ok((await p.textContent("#l-titre")) === "Niveaux 401 à 420" && (await p.textContent("#centaines [aria-current]")) === "401 à 500", "liste : une pastille mène à sa centaine");
await p.click("#centaines button:nth-child(1)");
await p.click("#l-suiv");
ok((await p.textContent("#l-titre")) === "Niveaux 21 à 40", "liste : page suivante");
await p.click("#l-retour");
await p.click("#jouer");
ok(!(await p.isVisible("#kit-banniere-simulee")), "pas de bannière pendant le jeu");
ok(await p.isVisible("#fiche") && !(await p.isVisible("#bulle")), "niveau 1 : la rampe est expliquée avant le guidage");
for (let i = 0; i < 19; i++) {
  const n = NIVEAUX[i];
  const vues = await fermerFiches();
  ok(vues === n.fiches.length, `niveau ${i + 1} : ${vues} élément(s) expliqué(s)`);
  if (i < 2) ok(await p.isVisible("#bulle"), `niveau ${i + 1} : guidage à la main`);
  if (i < 2) ok(await p.isDisabled("#indice"), `niveau ${i + 1} : pas d'indice pendant le guidage`);
  if (i === 13) {
    await p.click("#lacher");
    ok((await resultat()) === "Presque !", "sans pièce, on rate : « " + (await p.textContent("#r-texte")) + " »");
    await p.click("#r-suite");
    await p.waitForSelector("#resultat", { state: "hidden" });
    await toucher(2, 2); const a = await p.evaluate(() => __billes.pieces[0].d);
    await toucher(2, 2); const z = await p.evaluate(() => __billes.pieces[0].d);
    await toucher(2, 2);
    ok(a === 1 && z === -1 && (await nb()) === 0, "toucher une pièce : droite, gauche, puis retirée");
    await p.click("#aide");
    ok(await p.isVisible("#fiche"), "« ? » revoit les explications");
    await fermerFiches();
  }
  if (i === 12) {             // indice : sans réserve, une vidéo pose une pièce de la solution
    await p.click("#indice");
    await p.click('#kit-fenetre [data-act="video"]');
    await p.waitForFunction(() => __billes.pieces.some((x) => x.indice));
    const pi = await p.evaluate(() => __billes.pieces[0]);
    ok(n.solution.some((s) => s.x === pi.x && s.y === pi.y && s.type === pi.type && s.d === pi.d), "indice : une vidéo pose une pièce bien placée");
    await toucher(pi.x, pi.y);
    ok((await nb()) === 1, "indice : la pièce posée ne bouge plus");
    await p.click("#vider");
    ok((await nb()) === 1, "« Vider » garde la pièce de l'indice");
    await p.evaluate(() => { __billes.pieces.length = 0; });
  }
  await poser(n, i === 0);
  ok((await nb()) === n.solution.length, `niveau ${i + 1} : pièces posées`);
  await p.click("#lacher");
  ok((await resultat()) === "Bravo !", `niveau ${i + 1} réussi avec sa solution`);
  await p.click("#r-suite");
}
const pubs = await p.evaluate(() => __pubs);
ok(pubs.video === 1 && pubs.inter >= 1 && pubs.inter <= 2, `pubs : ${pubs.inter} interstitielle(s) en 19 niveaux (une partie sur 2 dès le niveau 3, 2 min d'écart), ${pubs.video} vidéo`);
// un niveau de chaque sorte : arrivée de chaque élément, grand et maxi plateaux, trois billes
// niveau défi : annonce à l'ouverture
await p.evaluate(() => __billes.ouvrir(27));
ok(await p.isVisible("#kit-fenetre.open") && (await p.textContent("#kit-fenetre")).includes("Niveau défi"), "niveau 28 : un défi, annoncé à l'ouverture");
await fermerFiches();
await p.click("#retour");
// nouveautés du 21/12, du 24/12 et d'après le 100 (aiguillage, deux cadenas, un seul passage, portillon) : mur de portes, ouvrir pour l'autre, piège, tout est posé, rampe de verre, boutons de couleur, inverseur
const nouveautes = ["mur", "ouvrir", "piege", "orienter", "verre", "boutons", "inverseur", "aiguillage", "deuxcoups", "unpassage", "portillon", "levier", "canon", "anticanon", "choix", "coulisse", "reparer", "plomb"].map((f) => NIVEAUX.findIndex((n) => n.fiches.includes(f)));
const sortes = [27, 19, 23, 35, 47, 59, 71, 74, ...nouveautes, NIVEAUX.findIndex((n) => n.poses && !n.fiches.length && !n.chrono), NIVEAUX.findIndex((n) => n.classe === "x"), NIVEAUX.findIndex((n) => n.repare === 2), NIVEAUX.findIndex((n, i) => i > 200 && n.classe === "defi"), NIVEAUX.findIndex((n, i) => i > 40 && n.classe === "d"), NIVEAUX.length - 1].filter((i, j, t) => i >= 0 && t.indexOf(i) === j);
for (const i of sortes) {
  const n = NIVEAUX[i];
  await p.evaluate((i) => __billes.ouvrir(i), i);
  await fermerFiches();
  await poser(n);
  await p.click("#lacher");
  ok((await resultat()) === "Bravo !", `niveau ${i + 1} (${n.classe}, ${n.l}×${n.h}${n.verte ? ", 3 billes" : ""}) réussi avec sa solution`);
  await p.click("#r-accueil");
  await p.waitForSelector("#accueil:not([hidden])");
}
// le mur : un toucher le retire ; une rampe à sa place n'arrête pas le tir
{
  const i = NIVEAUX.findIndex((n) => n.fiches.includes("anticanon")), n = NIVEAUX[i], m = n.solution.find((s) => s.type === "mur");
  const nb = () => p.evaluate(() => __billes.pieces.length);
  await p.evaluate((i) => __billes.ouvrir(i), i); await fermerFiches();
  await p.click("#stock [data-type=mur]"); await toucher(m.x, m.y);
  const pose = await nb(); await toucher(m.x, m.y);
  ok(pose === 1 && (await nb()) === 0, "le mur se pose, et un toucher le retire");
  await p.click("#stock [data-type=rampe]"); await toucher(m.x, m.y);
  await p.click("#lacher"); await resultat();
  ok((await p.textContent("#r-texte")).includes("arrête un tir"), "canon : une rampe n'arrête pas le tir, et le jeu le dit");
  await p.click("#r-accueil"); await p.waitForSelector("#accueil:not([hidden])");
}
// à toi l'ordre : l'ordre de départ rate, l'indice donne le bon ; répare la machine : pas plus de réparations que permis
{
  const i = NIVEAUX.findIndex((n) => n.choix), n = NIVEAUX[i];
  await p.evaluate((i) => __billes.ouvrir(i), i); await fermerFiches();
  ok((await ordre()).join() === "rouge,bleue,verte" && (await p.textContent("#mode")).includes("tour de départ"), "à toi l'ordre : rouge, bleue, verte au départ");
  await toucher(n[(await ordre())[0]].depart, -1);
  ok((await ordre()).join() === "bleue,rouge,verte", "à toi l'ordre : toucher une bille échange son tour avec la suivante");
  await p.click("#retour");
  const j = NIVEAUX.findIndex((n) => n.repare === 1), m = NIVEAUX[j], etat = () => p.evaluate(() => __billes.pieces.map((q) => [q.x, q.y, q.d].join()).sort().join(" "));
  await p.evaluate((j) => __billes.ouvrir(j), j); await fermerFiches();
  const depart = await etat();
  await toucher(m.poses[0].x, m.poses[0].y); const un = await etat();
  await toucher(m.poses[1].x, m.poses[1].y);
  ok(un !== depart && (await etat()) === un && (await p.textContent("#mode")).startsWith("Plus de réparation"), "répare la machine : une réparation de trop est refusée");
  await p.click("#vider");
  ok((await etat()) === depart, "répare la machine : « Vider » remet la machine de départ");
  await p.click("#retour");
}
// contre la montre : plateau caché avant le départ, réussite, temps écoulé, vidéo pour 5 secondes, puis sans chrono
// (après le 200, deux suffisent : même écran, et verifier-niveaux.cjs contrôle toutes les solutions)
const chronos = NIVEAUX.map((n, i) => (n.chrono && (i < 200 || i === 202 || i === 392) ? i : -1)).filter((i) => i >= 0);
for (const i of chronos) {
  await p.evaluate((i) => __billes.ouvrir(i), i);
  if (i === chronos[0]) {
    ok((await p.isVisible("#pret")) && !(await p.isVisible("#plateau")) && (await p.textContent("#p-titre")).startsWith("Nouveau !"), "contre la montre : annoncé, plateau caché avant le départ");
    await p.click("#p-ok");
    ok((await p.isVisible("#plateau")) && (await p.evaluate(() => __billes.chrono)) && (await p.isDisabled("#indice")), "contre la montre : le chrono part avec le plateau, sans indice");
    await p.click("#retour");
    ok(!(await p.evaluate(() => __billes.chrono)), "contre la montre : quitter arrête le chrono");
    await p.evaluate((i) => __billes.ouvrir(i), i);
  }
  await p.click("#p-ok");
  await poser(NIVEAUX[i]);
  await p.click("#lacher");
  ok((await resultat()) === "Bravo !" && (await p.textContent("#r-texte")).startsWith("Fini en "), `niveau ${i + 1} (contre la montre, ${NIVEAUX[i].chrono} s) réussi avec sa solution`);
  await p.click("#r-accueil");
  await p.waitForSelector("#accueil:not([hidden])");
}
{
  const i = chronos.find((k) => !NIVEAUX[k].poses), n = NIVEAUX[i], avancer = (s) => p.evaluate((s) => __billes.avancer(s), s);
  await p.evaluate((i) => __billes.ouvrir(i), i);
  await p.click("#p-ok");
  await toucher(n.solution[0].x, n.solution[0].y);
  await avancer(n.chrono);
  ok((await resultat()) === "Temps écoulé !" && (await p.textContent("#r-texte")).includes("2 pièces"), "temps écoulé : raté, il restait 2 pièces");
  ok((await p.isVisible("#r-plus")) && !(await p.isVisible("#r-sans")), "temps écoulé : une vidéo propose 5 secondes de plus");
  await p.click("#r-plus"); await p.waitForSelector("#pret:not([hidden])");
  ok((await p.textContent("#p-temps")) === `${n.chrono + 5} s`, "vidéo : 5 secondes de plus");
  await p.click("#p-ok");
  ok((await nb()) === 0, "nouvel essai : le plateau est vidé");
  await poser(n); await avancer(n.chrono + 5);
  ok((await resultat()) === "Bravo !", "temps écoulé avec tout posé : les billes partent toutes seules");
  await p.click("#r-accueil");
  await p.evaluate((i) => __billes.ouvrir(i), i);
  await p.click("#p-ok");
  for (let k = 0; k < 3; k++) { await avancer(n.chrono); await resultat(); if (k < 2) { await p.click("#r-suite"); await p.waitForFunction(() => __billes.chrono); } }
  await p.click("#r-sans");
  ok(!(await p.evaluate(() => __billes.chrono)) && (await p.isEnabled("#indice")), "après 3 échecs : jouer sans chrono, indice permis");
  await poser(n); await p.click("#lacher");
  ok((await resultat()) === "Bravo !", "sans chrono : le niveau est réussi");
  await p.click("#r-accueil");
}
// contre la montre : la barre du chrono rétrécit le plateau, qui doit être remesuré (sinon : fantômes en bas, rampes impossibles à toucher)
{
  const i = 151, avancer = (s) => p.evaluate((s) => __billes.avancer(s), s);
  const image = () => p.evaluate(() => new Promise((fini) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const c = document.getElementById("plateau"), h = Math.round(c.height * .15);
    fini({ net: c.height === Math.floor(c.clientHeight * Math.min(devicePixelRatio, 2)), bas: c.getContext("2d").getImageData(0, c.height - h, c.width, h).data.join() });
  }))));
  await p.evaluate((i) => __billes.ouvrir(i), i);
  await p.click("#p-ok"); await avancer(-60);
  const avant = await image();
  ok(avant.net, "contre la montre : le plateau est mesuré avec la barre du chrono");
  // on touche là où la case se voit : le dessin est étiré si la taille mémorisée n'est pas celle affichée
  const vu = await p.evaluate(() => { const c = document.getElementById("plateau"), r = c.getBoundingClientRect(), q = __billes.centre(1, 6);
    return { x: q.x, y: r.top + (q.y - r.top) * c.clientHeight * Math.min(devicePixelRatio, 2) / c.height }; });
  await p.mouse.click(vu.x, vu.y); await p.mouse.click(vu.x, vu.y);
  ok(await p.evaluate(() => __billes.pieces.length === 1 && __billes.pieces[0].y === 6 && __billes.pieces[0].d === -1), "contre la montre : une rampe de la dernière ligne se retourne");
  await p.click("#lacher"); await resultat(); await p.click("#r-suite"); await p.waitForFunction(() => __billes.chrono);
  ok((await image()).bas === avant.bas, "contre la montre : aucun fantôme en bas après un nouvel essai");
  await p.click("#retour");
}
// rien ne se pose derrière un tuyau (niveau 692) : ni au toucher, ni en glissant, ni en déplaçant une pièce à réparer (niveau 404)
{
  const derriere = (i) => [...B.tuyaux(NIVEAUX[i]).corps].map((k) => k.split(",").map(Number));
  await p.evaluate(() => __billes.ouvrir(691)); await fermerFiches();
  for (const [x, y] of derriere(691)) { await toucher(x, y); await glisserRampe(x, y); }
  ok(derriere(691).length === 2 && (await nb()) === 0, "tuyau : aucune pièce ne se pose derrière");
  await glisserRampe(3, 5);
  ok((await nb()) === 1, "tuyau : la case d'à côté reste libre");
  await p.click("#retour");
  await p.evaluate(() => __billes.ouvrir(403)); await fermerFiches();
  const poses = () => p.evaluate(() => __billes.pieces.map((q) => [q.x, q.y].join()).sort().join(" ")), avant = await poses();
  const o = NIVEAUX[403].poses.find((q) => !q.bloque);
  for (const c of derriere(403)) await deplacer([o.x, o.y], c);
  ok(derriere(403).length > 0 && (await poses()) === avant, "tuyau : une pièce à réparer glissée derrière revient à sa place");
  await p.click("#retour");
}
// boutique : un lot d'indices acheté (paiement simulé), puis un indice utilisé sans vidéo
await p.click("#boutique-btn");
await p.click('[data-buy="billes_indices_s"]');
await p.click('.kit-paiement [data-r="ok"]');
await p.waitForSelector("#kit-fenetre.open .kit-surtitre"); await p.click('#kit-fenetre [data-act="close"]');
await p.waitForFunction(() => __billes.save.indices === 5).catch(() => {});
ok((await p.evaluate(() => __billes.save.indices)) === 5, "boutique : 5 indices achetés");
await p.click("#b-retour");
await p.evaluate(() => __billes.ouvrir(30));
await fermerFiches();
await p.click("#indice");
ok((await p.evaluate(() => __billes.save.indices)) === 4 && (await nb()) === 1, "indice en réserve : utilisé sans vidéo");
await p.click("#retour");
await p.reload();
ok(Object.keys(await p.evaluate(() => __billes.save.reussis)).length === new Set([...Array(19).keys(), ...sortes, ...chronos]).size, "la progression est gardée après rechargement");
// une sauvegarde du prototype à 8 niveaux : ses niveaux prennent leur place parmi les nouveaux
await p.evaluate(() => localStorage.setItem("billes.v1", JSON.stringify({ reussis: { 1: true, 2: true, 3: true, 4: true, 5: true }, vus: {}, schema: 3, son: false })));
await p.reload();
ok(Object.keys(await p.evaluate(() => __billes.save.reussis)).join() === "1,2,3,11,12", "ancienne sauvegarde : niveaux 4 et 5 devenus 11 et 12");
ok(await p.evaluate(() => __billes.save.sound === false && !Kit.Sound.sfx), "ancienne sauvegarde : sons coupés gardés");
ok((await p.textContent("#jouer")) === "Jouer · niveau 4", "« Jouer » mène au premier niveau pas encore réussi");
// réglages › effacer ma progression : annuler ne change rien, confirmer efface et fait revenir le tuto
await p.click("#reglages-btn"); await p.click('#kit-fenetre [data-act="reset"]'); await p.waitForSelector('#kit-fenetre [data-act="yes"]'); await p.click('#kit-fenetre [data-act="close"]');
await p.waitForSelector("#kit-fenetre.open", { state: "detached" }).catch(() => {}); await p.waitForTimeout(300);
ok(Object.keys(await p.evaluate(() => __billes.save.reussis)).length === 5, "effacer : annuler garde la progression");
await p.click("#reglages-btn"); await p.click('#kit-fenetre [data-act="reset"]'); await p.click('#kit-fenetre [data-act="yes"]');
await p.waitForFunction(() => !Object.keys(__billes.save.reussis).length);
await p.reload();
ok(await p.evaluate(() => !Object.keys(__billes.save.reussis).length && !Object.keys(__billes.save.vus).length), "effacer : progression effacée");
await p.click("#jouer");
ok(await p.isVisible("#fiche"), "effacer : le tuto revient");
ok(!errs.length, "aucune erreur JavaScript" + (errs.length ? " : " + errs.join(" | ") : ""));
await b.close(); srv.close();
process.exit(echecs ? 1 : 0);
