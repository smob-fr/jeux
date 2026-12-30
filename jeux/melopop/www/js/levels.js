// Mélo Pop — définition des niveaux.
// Chaque niveau : moves (coups), colors (nb de couleurs, 4 à 6), target (score 1 étoile),
// collect (notes à récolter par couleur), ice (notes gelées à libérer, 1 ou 2 couches de glace).
// Depuis la version 2.3 (niveaux 61 à 500), en plus :
//   holes   cases vides [[r, c]…] (plateau en forme)
//   boites  boîtes à musique [[r, c, couches]…] : un alignement voisin retire une couche
//   cles    clés de sol [[r, c]…] à faire sortir par le bas du plateau
//   couacs  fausses notes [[r, c]…] : elles gagnent une case à chaque coup où on n'en casse aucune
//   reveils { depart: [[r, c]…], total, temps, max } : notes à compte à rebours, à aligner avant 0
//   tapis   { rangée: sens } : rangées qui avancent d'une case après chaque coup (1 → droite, -1 → gauche)

import { COUPS } from "./coups.js";

const N = 8;

// Notes gelées : dispositions clairsemées (6 à 12 notes), pour qu'il reste toujours des notes
// libres autour d'elles. « # » : note gelée.
const PATTERNS = {
  center: [
    "........",
    "........",
    "........",
    "..#..#..",
    "...##...",
    "..#..#..",
    "........",
    "........"],
  bottom: [
    "........",
    "........",
    "........",
    "........",
    "........",
    ".#.##.#.",
    "..#..#..",
    "........"],
  border: [
    "........",
    "..#..#..",
    ".#....#.",
    "........",
    "........",
    ".#....#.",
    "..#..#..",
    "........"],
  cross: [
    "........",
    "...#....",
    "....#...",
    ".#.##.#.",
    "........",
    "....#...",
    "...#....",
    "........"],
  diag: [
    "........",
    ".#....#.",
    "..#..#..",
    "........",
    "...##...",
    "........",
    ".#....#.",
    "........"],
  checker: [
    "........",
    "........",
    ".#.#.#..",
    "........",
    "..#.#.#.",
    "........",
    ".#.#.#..",
    "........"],
  corners: [
    "........",
    ".##..##.",
    "........",
    "........",
    "........",
    "........",
    ".##..##.",
    "........"],
  ring: [
    "........",
    "........",
    "..####..",
    "..#..#..",
    "..#..#..",
    "..####..",
    "........",
    "........"],
  note: [
    "........",
    ".....#..",
    ".....##.",
    ".....#..",
    ".....#..",
    "..###...",
    "..###...",
    "........"],
  arrow: [
    "........",
    "...##...",
    "..#..#..",
    ".#....#.",
    "...##...",
    "...##...",
    "........",
    "........"],
  zigzag: [
    "........",
    ".#......",
    "..#...#.",
    "...#.#..",
    "....#...",
    "........",
    ".#....#.",
    "........"],
  columns: [
    "........",
    ".#....#.",
    ".#....#.",
    "........",
    "........",
    ".#....#.",
    ".#....#.",
    "........"],
  smile: [
    "........",
    "..#..#..",
    "..#..#..",
    "........",
    ".#....#.",
    "..#..#..",
    "...##...",
    "........"],
  stairs: [
    "........",
    "......#.",
    ".....#..",
    "....#...",
    "...#....",
    "..#.....",
    ".#......",
    "........"],
  frame: [
    "........",
    ".##..##.",
    ".#....#.",
    "........",
    "........",
    ".#....#.",
    ".##..##.",
    "........"],
  wave: [
    "........",
    "........",
    ".#...#..",
    "#.#.#.#.",
    "...#...#",
    "........",
    "........",
    "........"],
};
// Glace épaisse. Cœur : les 4 cases du milieu.
// Coins : les notes posées sur les diagonales.
const DEEP = { heart: (r, c) => r >= 3 && r <= 4 && c >= 3 && c <= 4, coins: (r, c) => r === c || r + c === N - 1 };

function ice(pattern, layers = 1, deep = null) {
  const cells = [];
  PATTERNS[pattern].forEach((row, r) =>
    [...row].forEach((ch, c) => {
      if (ch === "#") cells.push([r, c, deep && DEEP[deep](r, c) ? 2 : layers]);
    }));
  return cells;
}

// Niveaux conçus à la main (1 → 20), puis génération progressive.
const HAND = [
  { moves: 20, colors: 4, target: 3000, tutorial: true },
  { moves: 18, colors: 4, target: 2500, collect: { 0: 15 }, intro: "collect" },
  { moves: 20, colors: 5, target: 4500, boosterTuto: true },
  { moves: 18, colors: 5, target: 2000, ice: ice("center"), intro: "ice" },
  { moves: 20, colors: 5, target: 3000, collect: { 1: 20, 3: 20 }, intro: "star" },
  { moves: 22, colors: 5, target: 3000, ice: ice("bottom") },
  { moves: 18, colors: 5, target: 6000, intro: "bomb" },
  { moves: 22, colors: 5, target: 3500, ice: ice("cross"), intro: "combo" },
  { moves: 20, colors: 5, target: 4000, collect: { 2: 25, 4: 25 } },
  { moves: 24, colors: 5, target: 4000, ice: ice("border") },
  { moves: 22, colors: 6, target: 5000 },
  { moves: 26, colors: 6, target: 3500, ice: ice("diag") },
  { moves: 22, colors: 6, target: 4000, collect: { 0: 20, 1: 20, 5: 20 } },
  { moves: 26, colors: 5, target: 4500, ice: ice("center", 1, "heart"), intro: "ice2" },
  { moves: 20, colors: 6, target: 8000 },
  { moves: 25, colors: 6, target: 5000, ice: ice("checker") },
  { moves: 30, colors: 6, target: 5000, collect: { 3: 30, 4: 30 }, ice: ice("bottom") },
  { moves: 30, colors: 6, target: 5500, ice: ice("corners") },
  { moves: 24, colors: 6, target: 6000, collect: { 0: 25, 2: 25, 5: 25 } },
  { moves: 35, colors: 6, target: 6000, ice: ice("ring") },
];

const CYCLE = ["score", "ice", "collect", "mixed"];
const ICE_ORDER = ["center", "cross", "border", "diag", "checker", "corners", "bottom", "ring"];

function generate(i) {
  const k = i - HAND.length; // 0, 1, 2…
  const kind = CYCLE[k % CYCLE.length];
  const tier = Math.floor(k / CYCLE.length);
  const base = { colors: 6, moves: 26 - Math.min(tier, 6), target: 6000 + tier * 600 };
  const pick = (n) => {
    const out = {};
    for (let j = 0; j < n; j++) out[(k + j * 2) % 6] = 25 + tier * 3;
    return out;
  };
  const pat = ICE_ORDER[tier % ICE_ORDER.length];
  if (kind === "score") return { ...base, target: 8000 + tier * 1000, moves: 22 };
  if (kind === "ice") return { ...base, moves: 32 - Math.min(tier, 2), ice: ice(pat, 1, tier >= 3 ? "heart" : null) };
  if (kind === "collect") return { ...base, collect: pick(2 + (tier % 2)) };
  return { ...base, moves: 32 - Math.min(tier, 4), collect: pick(2), ice: ice(pat) };
}

// Niveaux 61 et plus : chaque monde de 10 niveaux suit le même rythme (début facile, niveau 9
// difficile, niveau 10 « morceau de bravoure » qui mélange tout), et la difficulté monte doucement
// d'un monde à l'autre. Les nouvelles mécaniques arrivent une à une (MECANIQUES), puis se mélangent.
// Tirages déterministes : un niveau est toujours le même. Les coups viennent du robot (coups.js).

/** Plateaux en forme : « x » case vide. */
const FORMES = {
  coeur: ["x..xx..x", "........", "........", "........", "........", "x......x", "xx....xx", "xxx..xxx"],
  losange: ["xxx..xxx", "xx....xx", "x......x", "........", "........", "x......x", "xx....xx", "xxx..xxx"],
  croix: ["xx....xx", "xx....xx", "........", "........", "........", "........", "xx....xx", "xx....xx"],
  coins: ["xx....xx", "x......x", "........", "........", "........", "........", "x......x", "xx....xx"],
  lac: ["........", "........", "........", "...xx...", "...xx...", "........", "........", "........"],
  piliers: ["........", "........", ".x....x.", ".x....x.", ".x....x.", ".x....x.", "........", "........"],
  guitare: ["xx....xx", "xx....xx", "xx....xx", "x......x", "........", "........", "........", "x......x"],
  sablier: ["........", "x......x", "xx....xx", "xxx..xxx", "xx....xx", "x......x", "........", "........"],
  marches: ["xxxxx...", "xxxx....", "xxx.....", "xx......", "x.......", "........", "........", "........"],
};
/** Boîtes à musique : chiffre = couches. */
const BOITES = {
  centre: ["........", "........", "...11...", "..1221..", "..1221..", "...11...", "........", "........"],
  coins: ["11....11", "1......1", "........", "........", "........", "........", "1......1", "11....11"],
  damier: ["........", ".1.1.1.1", "........", "1.1.1.1.", "........", ".1.1.1.1", "........", "........"],
  mur: ["........", "........", "........", "........", "11111111", "........", "........", "........"],
  bloc: ["........", "........", "..1221..", "..2332..", "..2332..", "..1221..", "........", "........"],
  socle: ["........", "........", "........", "........", "........", "........", "12222221", "11111111"],
  cadre: ["........", ".111111.", ".1....1.", ".1....1.", ".1....1.", ".1....1.", ".111111.", "........"],
  piliers: ["........", ".2....2.", ".1....1.", ".1....1.", ".1....1.", ".1....1.", ".2....2.", "........"],
  marelle: ["...11...", "........", "..1..1..", "........", ".1.11.1.", "........", "..1..1..", "...11..."],
};
/** Fausses notes de départ. */
const COUACS = {
  coins: [[0, 6], [0, 7], [1, 7], [6, 0], [7, 0], [7, 1]],
  bas: [[7, 2], [7, 3], [7, 4], [7, 5]],
  centre: [[3, 3], [3, 4], [4, 3], [4, 4]],
  cotes: [[3, 0], [4, 0], [3, 7], [4, 7]],
  haut: [[0, 2], [0, 3], [0, 4], [0, 5], [1, 3]],
};
const TAPIS = [{ 2: 1, 5: -1 }, { 3: 1 }, { 4: -1 }, { 1: 1, 6: -1 }, { 2: -1, 4: 1, 6: -1 }];

/** Niveau où chaque mécanique apparaît (fiche « Nouveau ! »), puis elle revient de temps en temps. */
export const MECANIQUES = { boites: 61, formes: 81, cles: 101, couacs: 131, reveils: 161, tapis: 201 };

const ALL_PATTERNS = Object.keys(PATTERNS);
const RYTHME = ["score", "collect", "ice", "mixed", "collect", "ice", "score", "mixed", "ice2", "bravoure"];

function hasard(seed) {
  let x = (seed * 2654435761) >>> 0 || 1;
  return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; };
}
const grille = (rows, fn) => { const out = []; rows.forEach((l, r) => [...l].forEach((ch, c) => { const v = fn(ch, r, c); if (v) out.push(v); })); return out; };

/** Mécanique du niveau i (index depuis 0), ou null : la nouveauté d'abord, puis un tirage parmi celles déjà vues. */
function mecaniqueDe(i, r) {
  const n = i + 1;
  const vues = Object.entries(MECANIQUES).filter(([, d]) => n >= d);
  if (!vues.length) return null;
  // Les 10 niveaux qui suivent une nouveauté la font découvrir (un sur deux).
  const [nouv, debut] = vues[vues.length - 1];
  if (n - debut < 10) return (n - debut) % 2 === 0 ? nouv : null;
  return r() < 0.6 ? vues[Math.floor(r() * vues.length)][0] : null;
}

function generateMore(i) {
  const w = Math.floor(i / 10) - 6;          // 0 pour le monde 7
  const p = i % 10;
  const r = hasard(i * 7 + 3);
  const d = Math.min(w, 40);                 // la difficulté plafonne vers le monde 46
  const kind = RYTHME[p];
  const lv = { colors: kind === "score" && r() < 0.35 ? 5 : 6, target: 6000 };
  const meca = mecaniqueDe(i, r);
  const n = i + 1;
  if (meca && n === MECANIQUES[meca]) lv.intro = meca;

  // Plateau en forme (avant tout le reste : les autres éléments évitent les cases vides).
  const vide = new Set();
  if (meca === "formes" || (meca && meca !== "tapis" && n > MECANIQUES.formes + 10 && r() < 0.3)) {
    const noms = Object.keys(FORMES);
    const f = lv.intro ? "coeur" : noms[Math.floor(r() * noms.length)];
    lv.holes = grille(FORMES[f], (ch, rr, cc) => ch === "x" && [rr, cc]);
    lv.holes.forEach(([rr, cc]) => vide.add(rr * 8 + cc));
  }
  const libre = (rr, cc) => !vide.has(rr * 8 + cc);
  const prendre = (rr, cc) => { vide.add(rr * 8 + cc); };
  if (meca === "tapis") {
    lv.tapis = lv.intro ? { 3: 1 } : TAPIS[Math.floor(r() * TAPIS.length)];
    for (const row of Object.keys(lv.tapis)) for (let cc = 0; cc < 8; cc++) prendre(+row, cc);
  }

  // score à atteindre : plus bas sur un plateau en forme (moins de notes)
  const cible = () => Math.round((12000 + Math.min(d, 30) * 300) * (lv.holes ? 0.75 : 1) / 100) * 100;
  const couleurs = (k) => {
    const out = {}, pool = [0, 1, 2, 3, 4, 5].slice(0, lv.colors);
    for (let j = 0; j < k; j++) out[pool.splice(Math.floor(r() * pool.length), 1)[0]] = Math.round((14 + Math.min(d, 18) + Math.floor(r() * 5)) * (lv.holes ? 0.75 : 1));
    return out;
  };
  const glace = (layers, deep) => {
    const pat = ALL_PATTERNS[Math.floor(r() * ALL_PATTERNS.length)];
    const cells = ice(pat, layers, deep).filter(([rr, cc]) => libre(rr, cc));
    const gel = new Set(cells.map(([rr, cc]) => rr * 8 + cc));
    // une note gelée doit pouvoir être alignée : au moins 3 cases de suite autour d'elle, sans case vide
    // ni autre note gelée
    const ok = (rr, cc, moi) => rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && libre(rr, cc) && (rr * 8 + cc === moi || !gel.has(rr * 8 + cc));
    return cells.filter(([rr, cc]) => {
      const moi = rr * 8 + cc;
      for (const [dr, dc] of [[0, 1], [1, 0]]) for (let k = -2; k <= 0; k++)
        if ([0, 1, 2].every((j) => ok(rr + (k + j) * dr, cc + (k + j) * dc, moi))) return true;
      return false;
    });
  };

  // Objectif de base selon la place dans le monde. Avec une mécanique qui a son propre
  // objectif (boîtes, clés, fausses notes, réveils), l'objectif de base reste léger.
  const propre = meca && meca !== "formes" && meca !== "tapis";
  if (kind === "score" && !propre) lv.target = cible();
  else if (kind === "collect" || (kind === "mixed" && !propre)) lv.collect = couleurs(propre ? 1 : d < 10 ? 2 : 3);
  if (!propre && (kind === "ice" || kind === "ice2" || kind === "mixed" || kind === "bravoure")) {
    lv.ice = glace(1, kind === "ice2" ? "coins" : kind === "bravoure" || (d >= 5 && r() < 0.4) ? "heart" : null);
  }
  if (kind === "bravoure" && !propre) lv.collect = couleurs(2);
  if (lv.ice) lv.ice.forEach(([rr, cc]) => prendre(rr, cc));

  if (meca === "boites") {
    const noms = Object.keys(BOITES).filter((k) => n >= MECANIQUES.boites + 20 || !["bloc", "socle"].includes(k));
    const pat = BOITES[lv.intro ? "damier" : noms[Math.floor(r() * noms.length)]];
    const plus = d >= 20 ? 1 : 0;
    lv.boites = grille(pat, (ch, rr, cc) => ch !== "." && libre(rr, cc) && [rr, cc, Math.min(3, +ch + (plus && r() < 0.3 ? 1 : 0))]);
    // une boîte doit avoir une voisine jouable (sinon aucun alignement ne peut la toucher)
    const pris = new Set(lv.boites.map(([rr, cc]) => rr * 8 + cc));
    const voisine = (rr, cc) => rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && libre(rr, cc) && !pris.has(rr * 8 + cc);
    lv.boites = lv.boites.filter(([rr, cc]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) => voisine(rr + dr, cc + dc))
      || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) => pris.has((rr + dr) * 8 + cc + dc)));
  }
  if (meca === "cles") {
    const k = 2 + (d >= 20 || p === 9 ? 1 : 0);
    const cols = [0, 1, 2, 3, 4, 5, 6, 7].filter((cc) => [0, 1, 2, 3, 4, 5, 6, 7].some((rr) => libre(rr, cc)));
    lv.cles = [];
    for (let j = 0; j < k && cols.length; j++) {
      const cc = cols.splice(Math.floor(r() * cols.length), 1)[0];
      const rr = [2, 1, 0, 3, 4].find((x) => libre(x, cc)); // pas trop haut : moins de chemin
      if (rr === undefined) continue;
      lv.cles.push([rr, cc]); prendre(rr, cc);
    }
  }
  if (meca === "couacs") {
    const noms = Object.keys(COUACS);
    const choix = lv.intro ? ["coins"] : [noms[Math.floor(r() * noms.length)], ...(d >= 10 ? [noms[Math.floor(r() * noms.length)]] : [])];
    const vus = new Set();
    lv.couacs = choix.flatMap((k) => COUACS[k]).filter(([rr, cc]) => libre(rr, cc) && !vus.has(rr * 8 + cc) && vus.add(rr * 8 + cc));
  }
  if (meca === "reveils") {
    const depart = [];
    for (let j = 0; j < 2; j++) { const rr = 1 + Math.floor(r() * 6), cc = Math.floor(r() * 8); if (libre(rr, cc)) depart.push([rr, cc]); }
    lv.reveils = { depart, total: 3 + Math.min(4, Math.floor(d / 8)) + (p === 9 ? 1 : 0), temps: lv.intro ? 15 : Math.max(10, 15 - Math.floor(d / 8)), max: d >= 15 ? 2 : 1 };
  }
  if (!lv.collect && !lv.ice && !propre && lv.target === 6000) lv.target = cible();
  lv.moves = coupsDe(i, kind, d, p);
  return lv;
}

// Coups : nombre de coups dont le robot a eu besoin (coups.js, mesuré par outils/calibrer.mjs), multiplié
// par un coefficient qui baisse dans chaque monde (souffle en début de monde) et au fil des mondes.
// Le robot ne cherche pas les tuiles spéciales : un joueur fait mieux que lui. Repère (30/12/2026) : les
// niveaux 21 à 60, réglés à la main, donnent entre 0,5 et 1 fois les coups du robot.
const MARGE = [1.05, 1, 0.95, 0.92, 0.9, 0.88, 0.85, 0.82, 0.8, 0.9];
function coupsDe(i, kind, d, p) {
  const besoin = COUPS[i - 60];
  if (!besoin) return 30; // pas encore mesuré
  const marge = MARGE[p] - Math.min(d, 40) * 0.004;
  return Math.max(10, Math.min(40, Math.round(besoin * marge)));
}

export const LEVEL_COUNT = 500;

// Les niveaux sont regroupés en « mondes » de 10, chacun avec son ambiance (et sa couleur).
const NOMS = [
  "Prélude", "Allegro", "Andante", "Scherzo", "Nocturne", "Crescendo",
  "Valse", "Menuet", "Rondo", "Fugue", "Sonate", "Ballade", "Sérénade", "Rhapsodie", "Boléro", "Tango",
  "Samba", "Bossa nova", "Swing", "Blues", "Ragtime", "Calypso", "Flamenco", "Polka", "Mazurka", "Gavotte",
  "Gigue", "Barcarolle", "Berceuse", "Fanfare", "Marche", "Toccata", "Fantaisie", "Caprice", "Étude", "Impromptu",
  "Arpège", "Pizzicato", "Staccato", "Legato", "Vivace", "Presto", "Largo", "Adagio", "Fortissimo", "Symphonie",
  "Concerto", "Opéra", "Rappel", "Grand Final",
];
const TEINTES = [285, 330, 200, 30, 240, 160];
export const WORLDS = NOMS.map((name, k) => ({ name, hue: k < 6 ? TEINTES[k] : (285 + k * 47) % 360 }));

const cache = [];
export function getLevel(index) {
  if (!cache[index]) cache[index] = index < HAND.length ? HAND[index] : index < 60 ? generate(index) : generateMore(index);
  // copie : le jeu peut modifier le niveau en cours sans toucher la définition
  return JSON.parse(JSON.stringify({ number: index + 1, collect: {}, ice: [], ...cache[index] }));
}
