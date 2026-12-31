#!/usr/bin/env node
// Fabrique, avec les dessins du jeu lui-même : les icônes (web/icons, assets/icon-only.png), l'écran de démarrage
// (assets/splash*.png), l'image de présentation et les captures de la fiche Google Play (docs/fiches/mecabille), et la démo jouable
// montrée dans nos autres jeux (promo/demo.html et son affiche).
// Usage : npm run images (construit www/ avant et après). Nécessite Playwright.
import http from "node:http";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url), { chromium } = require("playwright");
const JEU = resolve(dirname(fileURLToPath(import.meta.url)), ".."), FICHE = resolve(JEU, "../../docs/fiches/mecabille");
const lire = (f) => readFileSync(join(JEU, f), "utf8");
for (const d of [FICHE, join(JEU, "web/icons"), join(JEU, "assets"), join(JEU, "promo")]) mkdirSync(d, { recursive: true });

/* ---------- la démo jouable : le moteur et les dessins du jeu, un vrai niveau (le 86) ---------- */
const N = require("../niveaux.js");
const dessins = [...lire("index.html").matchAll(/\/\* dessins : [^\n]*\n([\s\S]*?)\/\* fin de la reprise \*\//g)].map((m) => m[1]);
if (dessins.length !== 2) throw new Error("index.html : repères des dessins introuvables");
const constantes = [/^const reduit = .*$/m, /^const HAUT = .*$/m].map((r) => lire("index.html").match(r)[0]).join("\n");
const police = (w) => `@font-face{font-family:F;font-weight:${w};src:url(data:font/woff2;base64,${readFileSync(join(JEU, `web/fonts/fredoka-latin-${w}-normal.woff2`)).toString("base64")}) format("woff2")}`;
const { l, h, fixes, rouge, bleue, verte, stock, solution } = N[85];
writeFileSync(join(JEU, "promo/demo.html"), lire("outils/demo-modele.html")
  .replace("/*POLICES*/", () => police(600) + police(700))
  .replace("/*MOTEUR*/", () => lire("moteur.js") + "\n" + lire("trajet.js"))
  .replace("/*DESSINS*/", () => [constantes, ...dessins].join("\n"))
  .replace("/*NIVEAU*/", () => JSON.stringify({ l, h, fixes, rouge, bleue, verte, stock, solution })));

/* ---------- les images ---------- */
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".woff2": "font/woff2", ".png": "image/png" };
const srv = http.createServer((q, r) => {
  const f = q.url.split("?")[0];
  try { const d = readFileSync(join(JEU, "www", f === "/" ? "index.html" : f)); r.writeHead(200, { "Content-Type": TYPES[extname(f || ".html")] || "text/html; charset=utf-8" }); r.end(d); }
  catch { r.writeHead(404); r.end(); }
});
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const URL_JEU = `http://127.0.0.1:${srv.address().port}/`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, reducedMotion: "reduce" });
await p.addInitScript(() => { localStorage.getItem("billes.v1") || localStorage.setItem("billes.v1", JSON.stringify({ schema: 4, stats: false, reussis: Object.fromEntries(Array.from({ length: 436 }, (_, i) => [i + 1, true])), vus: { gestes: true, retourner: true, chrono: true } })); });
await p.goto(URL_JEU);
await p.evaluate(() => Promise.all([400, 600, 700].map((w) => document.fonts.load(`${w} 40px Fredoka`))));

const png = async (fichier, fn, ...args) => writeFileSync(fichier, Buffer.from((await p.evaluate(`(${fn})(...${JSON.stringify(args)})`)).split(",")[1], "base64"));
const icone = (t) => { const e = document.createElement("canvas"); e.width = e.height = t; const c = e.getContext("2d", { alpha: false }); c.imageSmoothingQuality = "high"; c.scale(t / 1024, t / 1024); __billes.dessins.icone(c); return e.toDataURL(); };
for (const [f, t] of [["web/icons/icon-180.png", 180], ["web/icons/icon-192.png", 192], ["web/icons/icon-512.png", 512], ["assets/icon-only.png", 1024]]) await png(join(JEU, f), icone, t);
await png(join(FICHE, "icone-512.png"), icone, 512);
// fond, nom et illustration : écran de démarrage (tout tient au centre, les bords sont coupés sur un téléphone) et bannière du store
const affiche = (w, h, il, nom, sous, uni) => {
  const e = document.createElement("canvas"); e.width = w; e.height = h; const c = e.getContext("2d", { alpha: false });
  const g = c.createRadialGradient(w / 2, h * .3, 0, w / 2, h * .3, Math.max(w, h) * .75);
  g.addColorStop(0, "#3f86a3"); g.addColorStop(.48, "#1d4257"); g.addColorStop(1, "#122431"); c.fillStyle = uni || g; c.fillRect(0, 0, w, h);
  c.save(); c.translate(il.x, il.y); c.scale(il.l / 840, il.l / 840); __billes.dessins.illustration(c); c.restore();
  const s = nom.s; c.font = `700 ${s}px Fredoka`; c.textBaseline = "alphabetic";
  const a = c.measureText("Méca").width, x = nom.centre ? (w - c.measureText("Mécabılle").width) / 2 : nom.x;
  for (const [dy, c1, c2] of [[s * .07, "#0d2a3a", "#a8640f"], [0, "#fff4e0", "#ffd257"]]) { c.fillStyle = c1; c.fillText("Méca", x, nom.y + dy); c.fillStyle = c2; c.fillText("bılle", x + a, nom.y + dy); }
  const bx = x + a + c.measureText("b").width + c.measureText("ı").width / 2, by = nom.y - s * .68, r = s * .115;   // le point du « i »
  const q = c.createRadialGradient(bx - r * .3, by - r * .4, 0, bx - r * .3, by - r * .4, r * 1.6); q.addColorStop(0, "#ffb3a8"); q.addColorStop(.35, "#e02a22"); q.addColorStop(1, "#8a0f0c");
  c.fillStyle = q; c.beginPath(); c.arc(bx, by, r, 0, 7); c.fill();
  if (sous) { c.fillStyle = "#fff4e0"; c.font = `400 ${sous.s}px Fredoka`; c.fillText(sous.t, x, sous.y); }
  return e.toDataURL();
};
for (const f of ["splash", "splash-dark"]) await png(join(JEU, `assets/${f}.png`), affiche, 2732, 2732, { x: 916, y: 800, l: 900 }, { centre: true, s: 220, y: 1720 }, null, "#1d4257");   // fond uni, comme SplashScreen dans capacitor.config.json
await png(join(FICHE, "presentation-1024x500.png"), affiche, 1024, 500, { x: 556, y: 74, l: 440 }, { x: 56, s: 104, y: 268 }, { t: "Des centaines de niveaux à résoudre", s: 27, y: 330 });

// captures 1080 × 1920, sans la bannière simulée ni « Version »
await p.addStyleTag({ content: "#kit-banniere-simulee, #version { display: none !important } body.kit-banniere-simulee { --kit-banniere-h: 0px !important }" });
const capture = (n) => p.screenshot({ path: join(FICHE, n) });
const montrer = async (i, pieces) => {
  await p.evaluate((i) => { __billes.ouvrir(i); }, i);
  while (await p.isVisible("#fiche")) await p.click("#f-ok");
  if (await p.isVisible("#kit-fenetre.open")) { await p.click('#kit-fenetre [data-act="close"]'); await p.waitForTimeout(400); }
  await p.evaluate((q) => __billes.poser(q), pieces);
  await p.waitForTimeout(150);
};
await p.waitForTimeout(300); await capture("1-accueil.png");
await montrer(85, N[85].solution); await capture("2-partie.png");
const grand = N.findIndex((n, i) => i > 400 && n.classe === "x" && !n.poses && !n.choix);
await montrer(grand, N[grand].solution); await capture("3-maxi.png");
await p.click("#retour"); await p.click("#tous"); await p.waitForTimeout(200); await capture("4-niveaux.png");

const d = await b.newPage({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2 });
await d.goto(pathToFileURL(join(JEU, "promo/demo.html")).href); await d.waitForTimeout(500);
await d.screenshot({ path: join(JEU, "promo/affiche.jpg"), type: "jpeg", quality: 85 });
await b.close(); srv.close();
console.log("Images et démo prêtes");
