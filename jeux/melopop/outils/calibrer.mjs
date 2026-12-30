#!/usr/bin/env node
// Réglage des niveaux 61 à 500 par le robot : le vrai jeu, dans Chromium, sans animation.
//
//   node outils/calibrer.mjs              tous les niveaux 61 → 500, 3 parties chacun
//   node outils/calibrer.mjs 61 100 3     niveaux 61 à 100, 3 parties chacun (sans écrire coups.js)
//
// Pour chaque niveau, le robot (window.__melopop.coupRobot) joue avec 60 coups et on note combien il lui en
// a fallu pour atteindre l'objectif. La médiane va dans www/js/coups.js ; levels.js en tire le nombre de
// coups du niveau, avec une marge (MARGE). Un échec (réveil qui sonne, 60 coups pas assez) compte 70.
// À relancer après tout changement des niveaux 61+ ou des règles. Il faut d'abord « npm run build ».
import http from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { join, extname, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { cpus } from "node:os";

const { chromium } = createRequire(import.meta.url)("playwright");
const ICI = dirname(fileURLToPath(import.meta.url));
const WWW = resolve(ICI, "..", "www");
const [de = 61, a = 500, parties = 3] = process.argv.slice(2).map(Number);
const complet = de === 61 && a === 500;
const MAX = 60, ECHEC = 70;

const srv = http.createServer(async (req, res) => {
  let f = decodeURIComponent(req.url.split("?")[0]);
  if (f.endsWith("/")) f += "index.html";
  const p = join(WWW, f);
  try {
    const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2" };
    res.writeHead(200, { "Content-Type": types[extname(p)] || "application/octet-stream" });
    res.end(await readFile(p));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const url = `http://127.0.0.1:${srv.address().port}/`;
const navigateur = await chromium.launch();
const SAVE = JSON.stringify({ unlocked: 500, tutorialDone: true, boosterTutoDone: true, notif: false, lives: 5,
  intros: Object.fromEntries(["collect", "bomb", "ice", "star", "combo", "ice2", "boites", "formes", "cles", "couacs", "reveils", "tapis"].map((k) => [k, true])) });

/** Une partie du niveau n (numéro) : coups utilisés, ou ECHEC. */
async function partie(page, n) {
  return page.evaluate(async ({ n, MAX, ECHEC }) => {
    const m = window.__melopop;
    document.getElementById("kit-fenetre")?.classList.remove("open");
    m.save.lives = 5;
    await m.startLevel(n - 1);
    m.donnerCoups(MAX);
    const lv = m.state.level;
    const scoreSeul = m.state.objectifs.every((o) => o.id === "score");
    for (let k = 0; k < MAX + 5; k++) {
      const s = m.state;
      if (scoreSeul ? s.score >= lv.target : s.objectifs.every((o) => o.reste === 0)) return s.coupsJoues;
      if (s.ended || s.moves <= 0) return ECHEC;
      if (!(await m.coupRobot())) return ECHEC;
    }
    return ECHEC;
  }, { n, MAX, ECHEC });
}

async function ouvrir() {
  const ctx = await navigateur.newContext({ viewport: { width: 430, height: 900 } });
  await ctx.addInitScript((v) => { if (!sessionStorage.getItem("ok")) { localStorage.setItem("melopop.v1", v); sessionStorage.setItem("ok", "1"); } }, SAVE);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.error("  erreur dans la page :", e.message));
  await page.goto(url);
  await page.waitForSelector("#home.active", { timeout: 15000 });
  await page.evaluate(() => window.__melopop.rapide(0));
  return page;
}

const niveaux = [];
for (let n = de; n <= a; n++) niveaux.push(n);
const resultats = {};
let suivant = 0, faits = 0;
const t0 = Date.now();
async function ouvrier() {
  let page = await ouvrir(), joues = 0;
  while (suivant < niveaux.length) {
    const n = niveaux[suivant++];
    // une page neuve de temps en temps : la page ralentit au fil des parties
    if (++joues % 15 === 0) { await page.context().close(); page = await ouvrir(); }
    const essais = [];
    for (let k = 0; k < parties; k++) {
      try { essais.push(await partie(page, n)); } catch (e) {
        console.error(`  niveau ${n} : ${e.message.split("\n")[0]}`);
        await page.context().close(); page = await ouvrir();
        essais.push(ECHEC);
      }
    }
    essais.sort((x, y) => x - y);
    resultats[n] = essais;
    faits++;
    if (faits % 20 === 0) console.log(`${faits}/${niveaux.length} niveaux (${Math.round((Date.now() - t0) / 1000)} s)`);
  }
  await page.context().close();
}
await Promise.all(Array.from({ length: Math.max(1, Math.min(6, cpus().length)) }, ouvrier));
await navigateur.close();
srv.close();

const mediane = (l) => l[Math.floor(l.length / 2)];
const durs = niveaux.filter((n) => resultats[n].filter((v) => v === ECHEC).length * 2 > parties);
console.log(`\n${niveaux.length} niveaux en ${Math.round((Date.now() - t0) / 1000)} s.`);
for (const n of niveaux) console.log(`niveau ${n} : ${resultats[n].join(" ")}`);
if (durs.length) console.log(`\nLe robot échoue plus d'une fois sur deux : ${durs.join(", ")}`);
if (complet) {
  const coups = niveaux.map((n) => mediane(resultats[n]));
  const lignes = [];
  for (let i = 0; i < coups.length; i += 20) lignes.push("  " + coups.slice(i, i + 20).join(", ") + ",");
  await writeFile(join(WWW, "js", "coups.js"), `// Coups dont le robot a eu besoin pour finir chaque niveau à partir du 61 (médiane de ${parties} parties ; 70 = échec).
// Fichier GÉNÉRÉ par \`node outils/calibrer.mjs\` : ne pas modifier à la main.
export const COUPS = [
${lignes.join("\n")}
];
`);
  console.log("www/js/coups.js écrit.");
}
