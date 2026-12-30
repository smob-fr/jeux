#!/usr/bin/env node
// Éventail de joueurs imparfaits sur un niveau : mesure si les glisses sont « satisfaisantes » (demande du
// propriétaire, 10/12) : même sans décollage parfait, on passe par-dessus plusieurs bosses, on retombe dans
// une descente, et on repart pour un nouveau grand vol.
//   node outils/eventail.mjs 1-4 [1-2 …] [--svg dossier]   tableau, et une image SVG par niveau
// Joueurs (sans banquise, pour mesurer les vols ; « banquise » dit s'ils arrivent aussi avec elle) :
//   bon : le geste enseigné (appuie dans les descentes, lâche ailleurs) et pique s'il retomberait dans une montée ;
//   geste 0,1 s / 0,2 s : le geste enseigné avec du retard, sans jamais piquer ;
//   bon 0,2 s : le bon joueur avec 0,2 s de retard ;
//   débutant : appuie avec 0,2 s de retard, jamais en l'air.
// Par vol de plus de 0,4 s : bosses survolées (sommets entre le décollage et l'atterrissage), atterrissage dans
// une descente (pente < -0,1) ou non, type d'atterrissage du moteur (parfait, dur, boum).
import { createRequire } from "node:module";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const R = createRequire(import.meta.url)("./robots.cjs");
const { Pingo } = R;
const { SOUS_PAS } = Pingo;

const geste = (g) => g.p.ground && g.terrain.pente(g.p.x) < -0.02;
// décision prise avec « n » sous-pas de retard (1/240 s chacun)
function enRetard(robot, n) {
  const file = [];
  return (g) => { file.push(robot(g)); return file.length > n ? file.shift() : false; };
}
// Bon joueur imprécis : au sol, le geste avec « sol » sous-pas de retard ; en l'air, il commence son piqué avec
// « air » sous-pas de retard, mais lâche à temps avant la neige (il la voit venir).
function bonImprecis(sol, air) {
  const fileSol = [], fileAir = [];
  const b = R.bon();
  return (g) => {
    const p = g.p;
    if (p.ground) { fileAir.length = 0; fileSol.push(geste(g)); return fileSol.length > sol ? fileSol.shift() : false; }
    fileSol.length = 0;
    const veut = b(g);
    fileAir.push(veut);
    const d = fileAir.length > air ? fileAir.shift() : false;
    return d && p.y - g.terrain.h(p.x) > 70 + 0.15 * Math.max(0, -p.vy);   // lâche un peu plus tôt quand il tombe vite
  };
}
export const JOUEURS = {
  bon: () => R.bon(),
  "bon, sol 0,1 s": () => bonImprecis(24, 0),
  "bon, sol 0,2 s": () => bonImprecis(48, 0),
  "bon, piqué 0,15 s": () => bonImprecis(24, 36),
  "sans piqué 0,1 s": () => enRetard(geste, 24),
  débutant: () => R.debutant(),
};
export const COULEURS = { bon: "#2e7d32", "bon, sol 0,1 s": "#1565c0", "bon, sol 0,2 s": "#6a1b9a", "bon, piqué 0,15 s": "#ef6c00", "sans piqué 0,1 s": "#c2185b", débutant: "#8d6e63" };

/** Sommets du relief (x), pour compter les bosses survolées. */
function sommets(niveau) {
  const P = niveau.points, s = [];
  for (let i = 1; i + 1 < P.length; i++) if (P[i][1] >= P[i - 1][1] && P[i][1] > P[i + 1][1]) s.push(P[i][0]);
  return s;
}

/** Fait jouer un joueur ; renvoie ses vols, sa trajectoire et son bilan. */
export function jouerJoueur(niveau, robot, { banquise = false } = {}) {
  const S = sommets(niveau);
  let dernier = null;
  const vols = [], traj = [];
  const g = Pingo.creerPartie({ niveau, rejeu: !banquise, on: (t, d) => { if (t === "atterrissage") dernier = d.type; } });
  let vol = null, k = 0;
  while (g.etat === "jeu" && g.time < 200) {
    g.hold = robot(g); g.step(SOUS_PAS); k++;
    const p = g.p;
    if (k % 6 === 0) traj.push([p.x, p.y]);
    if (!p.ground && !vol) vol = { x0: p.x, t0: g.time };
    if (p.ground && vol) {
      if (g.time - vol.t0 > 0.4) {
        const pente = g.terrain.pente(p.x);
        vols.push({ x0: vol.x0, x1: p.x, bosses: S.filter((x) => x > vol.x0 && x < p.x).length, descente: pente < -0.1, type: dernier, pente });
      }
      vol = null;
    }
  }
  return { etat: g.etat, temps: g.time, m: g.m, vols, traj };
}

/** Bilan d'un éventail : par joueur, et global. */
export function eventail(niveau) {
  const res = {};
  for (const [nom, fab] of Object.entries(JOUEURS)) {
    const r = jouerJoueur(niveau, fab());
    const b = jouerJoueur(niveau, fab(), { banquise: true });
    const V = r.vols;
    res[nom] = { ...r, banquise: b.etat === "gagne", vols: V,
      nVols: V.length,
      grands: V.filter((v) => v.bosses >= 2).length,
      moyBosses: V.length ? V.reduce((s, v) => s + v.bosses, 0) / V.length : 0,
      enDescente: V.length ? V.filter((v) => v.descente).length / V.length : 1,
      boums: V.filter((v) => v.type === "boum").length,
      parfaits: V.filter((v) => v.type === "parfait").length };
  }
  return res;
}

/** Image SVG : relief, trajectoires des joueurs, points d'atterrissage (vert : descente, rouge : non). */
export function svg(niveau, res, { titre = niveau.id } = {}) {
  const P = niveau.points.filter(([x]) => x > -400);
  const xMax = Math.max(...Object.values(res).map((r) => r.traj.length ? r.traj[r.traj.length - 1][0] : 0), P[P.length - 1][0]);
  const ligne = 2600, k = 0.25;                  // une ligne de l'image = 2 600 px du niveau, à l'échelle 1/4
  const lignes = Math.ceil((xMax + 400) / ligne);
  // chaque ligne a sa propre fenêtre de hauteurs (le parcours monte et descend)
  const fen = [];
  for (let L = 0; L < lignes; L++) {
    const a = -400 + L * ligne, b = a + ligne;
    const ys = [...P.filter(([x]) => x >= a - 600 && x <= b + 600).map(([, y]) => y), ...Object.values(res).flatMap((r) => r.traj.filter(([x]) => x >= a && x <= b).map(([, y]) => y))];
    fen.push([Math.min(...ys) - 60, Math.max(...ys) + 40]);
  }
  const hL = Math.max(...fen.map(([a, b]) => b - a)) * k + 30;
  const W = ligne * k + 20, H = lignes * hL + 60;
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="sans-serif">`,
    `<rect width="${W}" height="${H}" fill="#dff1ff"/>`,
    `<text x="10" y="22" font-size="16" font-weight="bold" fill="#0b2340">${titre}</text>`];
  let lx = 10;
  for (const nom of Object.keys(res)) { out.push(`<rect x="${lx + 100}" y="10" width="12" height="12" fill="${COULEURS[nom]}"/><text x="${lx + 115}" y="21" font-size="11">${nom}</text>`); lx += 95; }
  // relief : courbe en cosinus entre les points, comme le moteur
  const h = (x) => { for (let i = 0; i + 1 < niveau.points.length; i++) { const [ax, ay] = niveau.points[i], [bx, by] = niveau.points[i + 1]; if (bx > x) { const t = Math.max(0, (x - ax) / (bx - ax)); return ay + (by - ay) * (1 - Math.cos(Math.PI * t)) / 2; } } return niveau.points[niveau.points.length - 1][1]; };
  for (let L = 0; L < lignes; L++) {
    const x0 = -400 + L * ligne, oy = 40 + L * hL, [yMin, yMax] = fen[L];
    const X = (x) => 10 + (x - x0) * k, Y = (y) => oy + (yMax - y) * k;
    out.push(`<g><clipPath id="c${L}"><rect x="10" y="${oy}" width="${ligne * k}" height="${hL - 10}"/></clipPath><g clip-path="url(#c${L})">`);
    let d = `M${X(x0)} ${Y(yMin)}`;
    for (let x = x0; x <= x0 + ligne; x += 20) d += ` L${X(x).toFixed(1)} ${Y(h(x)).toFixed(1)}`;
    out.push(`<path d="${d} L${X(x0 + ligne)} ${Y(yMin)}Z" fill="#ffffff" stroke="#7fa7c9" stroke-width="1"/>`);
    for (const [nom, r] of Object.entries(res)) {
      const pts = r.traj.filter(([x]) => x >= x0 - 50 && x <= x0 + ligne + 50);
      if (pts.length > 1) out.push(`<polyline fill="none" stroke="${COULEURS[nom]}" stroke-width="1.2" opacity=".75" points="${pts.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(" ")}"/>`);
      for (const v of r.vols) if (v.x1 >= x0 && v.x1 < x0 + ligne) out.push(`<circle cx="${X(v.x1).toFixed(1)}" cy="${Y(h(v.x1)).toFixed(1)}" r="3" fill="${v.type === "boum" ? "#d50000" : v.descente ? "#00c853" : "#ff1744"}" stroke="${COULEURS[nom]}" stroke-width="1"/>`);
    }
    out.push(`</g></g>`);
  }
  out.push("</svg>");
  return out.join("\n");
}

export function tableau(id, res) {
  const lignes = [`${id}`, "  joueur              temps    vols  ≥2 bosses  bosses/vol  en descente  parfaits  Boum  banquise"];
  for (const [nom, r] of Object.entries(res)) {
    lignes.push(`  ${nom.padEnd(18)} ${(r.etat === "gagne" ? r.temps.toFixed(1) + " s" : "—").padStart(7)} ${String(r.nVols).padStart(6)} ${String(r.grands).padStart(10)} ${r.moyBosses.toFixed(1).padStart(11)} ${(Math.round(r.enDescente * 100) + " %").padStart(12)} ${String(r.parfaits).padStart(9)} ${String(r.boums).padStart(5)}  ${r.banquise ? "arrive" : "rattrapé"}`);
  }
  return lignes.join("\n");
}

if (process.argv[1] && process.argv[1].endsWith("eventail.mjs")) {
  const args = process.argv.slice(2);
  const iSvg = args.indexOf("--svg"), dossier = iSvg >= 0 ? args[iSvg + 1] : null;
  const ids = args.filter((a, i) => /^\d+-\d+$|^test$|^course$/.test(a) && i !== iSvg + 1);
  if (dossier) mkdirSync(dossier, { recursive: true });
  for (const id of ids) {
    const [m, i] = id.split("-").map(Number);
    const n = Pingo.niveau(m, i) || Pingo.niveauConstruit(id);
    const res = eventail(n);
    console.log(tableau(id, res));
    if (dossier) writeFileSync(join(dossier, `${id}.svg`), svg(n, res));
  }
}
