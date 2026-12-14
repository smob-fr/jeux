#!/usr/bin/env node
// Test de bout en bout (Chromium piloté par Playwright) : tutoriel, les 5 niveaux joués au doigt avec leur
// solution, un échec, les pièces tournées et retirées, la sauvegarde. Code de sortie 1 en cas d'échec.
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
await p.goto(`http://127.0.0.1:${srv.address().port}/`);
const toucher = async (x, y) => { const c = await p.evaluate(([x, y]) => __billes.centre(x, y), [x, y]); await p.mouse.click(c.x, c.y); };
const nb = () => p.evaluate(() => __billes.pieces.length);
const resultat = async () => { await p.waitForSelector("#resultat:not([hidden])", { timeout: 15000 }); return p.textContent("#r-titre"); };

ok((await p.locator("#niveaux button:not([disabled])").count()) === 1, "accueil : seul le niveau 1 est ouvert");
await p.click("#jouer");
ok(await p.isVisible("#fiche") && !(await p.isVisible("#bulle")), "niveau 1 : la rampe est expliquée avant le guidage");
for (let i = 0; i < NIVEAUX.length; i++) {
  const n = NIVEAUX[i];
  let vues = 0;
  while (await p.isVisible("#fiche")) { await p.click("#f-ok"); vues++; }
  ok(vues === n.fiches.length, `niveau ${i + 1} : ${vues} élément(s) expliqué(s)`);
  if (i < 2) ok(await p.isVisible("#bulle"), `niveau ${i + 1} : guidage à la main`);
  if (i === 2) {
    await p.click("#lacher");
    ok((await resultat()) === "Presque !", "sans pièce, on rate : « " + (await p.textContent("#r-texte")) + " »");
    await p.click("#r-suite");
    await toucher(2, 2); const a = await p.evaluate(() => __billes.pieces[0].d);
    await toucher(2, 2); const z = await p.evaluate(() => __billes.pieces[0].d);
    await toucher(2, 2);
    ok(a === 1 && z === -1 && (await nb()) === 0, "toucher une pièce : droite, gauche, puis retirée");
    await p.click("#aide");
    ok(await p.isVisible("#fiche"), "« ? » revoit les explications");
    while (await p.isVisible("#fiche")) await p.click("#f-ok");
  }
  for (const s of n.solution) {
    if (i > 0) await p.click(`.piece[data-type="${s.type}"]`);
    await toucher(s.x, s.y);
    if (i > 0 && s.d === -1) await toucher(s.x, s.y);
  }
  ok((await nb()) === n.solution.length, `niveau ${i + 1} : pièces posées`);
  await p.click("#lacher");
  ok((await resultat()) === "Bravo !", `niveau ${i + 1} réussi avec sa solution`);
  if (i < NIVEAUX.length - 1) await p.click("#r-suite");
}
await p.reload();
ok(Object.keys(await p.evaluate(() => __billes.save.reussis)).length === 5, "la progression est gardée après rechargement");
ok(!errs.length, "aucune erreur JavaScript" + (errs.length ? " : " + errs.join(" | ") : ""));
await b.close(); srv.close();
process.exit(echecs ? 1 : 0);
