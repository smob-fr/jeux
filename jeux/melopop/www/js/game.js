// Mélo Pop — moteur de jeu « match-3 », tutoriel et interface.
import { getLevel, LEVEL_COUNT, WORLDS } from "./levels.js";
import { FX, PALETTE } from "./fx.js";
import { Sound } from "./sons.js";
import JEU from "../kit/jeu.js";
import {
  configurer, Ads, Store, Stats, Notify, rappelsStandard, ICONS,
  creerSauvegarde, creerVies, creerInventaire, creerCadeau, aujourdhui,
  fenetre, Ecrans, Boutique, Avis, ouvrirReglages, appliquerReglages, proposerRappels, Tutoriel, estNatif,
} from "../kit/index.js";

configurer(JEU);
const N = 8;
const GLYPHS = ["♪", "♫", "♩", "♬", "♭", "♯"].map((g) => g + "︎");
const RAINBOW = -1;

// Durées des animations (ms) : volontairement posées, pour qu'on voie chaque étape.
const T_SWAP = 270, T_POP = 380, T_FALL_BASE = 200, T_FALL_ROW = 60, T_PAUSE = 110;

const $ = (s, root = document) => root.querySelector(s);
let vitesse = 1; // < 1 : parties accélérées (tests automatiques)
// vitesse 0 : aucune attente (réglage des niveaux par le robot, outils/calibrer.mjs)
const sleep = (ms) => (vitesse === 0 ? Promise.resolve() : new Promise((r) => setTimeout(r, ms * vitesse)));
const key = (r, c) => r * N + c;
const inside = (r, c) => r >= 0 && r < N && c >= 0 && c < N;
const fmt = (n) => Math.round(n).toLocaleString("fr-FR");

/* ====================================================================== */
/* Sauvegarde                                                             */
/* ====================================================================== */
// Les noms des champs ne changent jamais : les joueurs gardent leur progression.
const BOOSTER_START = { hammer: 3, bomb: 2, star: 1, shuffle: 2, moves: 1 };
// Mode test (demande du propriétaire, 30/12/2026) : version web ouverte avec « ?tous » à la fin de l'adresse.
// Tous les niveaux ouverts, vies illimitées, bouton « Niveau au hasard », pas de statistiques. Sauvegarde à
// part (melopop.test.v1) : la vraie progression ne bouge pas. Jamais dans l'appli native.
const MODE_TEST = !estNatif() && new URLSearchParams(location.search).has("tous");
const sauvegarde = creerSauvegarde({
  cle: MODE_TEST ? "melopop.test.v1" : "melopop.v1",
  defauts: () => ({
    unlocked: 1, stars: {}, best: {}, lives: 5, livesTs: Date.now(),
    sound: true, music: true, haptics: true, boosters: { ...BOOSTER_START },
    boosterTutoDone: false, boosterSeen: {},
    lastGift: "", tutorialDone: false, intros: {},
    noAds: false, bought: {}, notif: null, // notif : null = pas encore proposé
    uid: "", stats: true, // statistiques anonymes (kit/stats.js)
  }),
  completer: (d) => { d.intros = d.intros || {}; d.bought = d.bought || {}; },
});
const save = sauvegarde.data;
if (MODE_TEST) Object.assign(save, { unlocked: LEVEL_COUNT, tutorialDone: true, boosterTutoDone: true, notif: false, stats: false, lives: 5 });
const persist = () => sauvegarde.enregistrer();
const vies = creerVies(save, { enregistrer: persist });
const inventaire = creerInventaire(save, { depart: BOOSTER_START, enregistrer: persist });
const GIFTS = [
  { kind: "hammer", label: "1 marteau", icon: "hammer" },
  { kind: "shuffle", label: "1 mélange", icon: "shuffle" },
  { kind: "life", label: "1 vie", icon: "heart" },
  { kind: "hammer2", label: "2 marteaux", icon: "hammer" },
];
const cadeau = creerCadeau(save, { tirages: GIFTS, enregistrer: persist });
const modal = fenetre;

/* ====================================================================== */
/* État de la partie                                                      */
/* ====================================================================== */
let level = null;
let grid = [];  // grid[r][c] = tuile | null
let score = 0, shownScore = 0, moves = 0, combo = 0;
let collected = {};
let busy = false, ended = true, videosCoups = 0; // vidéos « +5 coups » vues dans cette partie (à volonté)
/** Issue du niveau terminé, pour la sortie de secours du bouton pause : null, "gagne", "plusDeCoups" ou "perdu". */
let issue = null;
let hintTimer = 0, nextId = 1, cell = 40;
let booster = null; // "hammer" quand le marteau est armé
let tut = null;     // état du tutoriel en cours
// Mécaniques des niveaux 61 et plus (voir levels.js)
let trous = new Set();         // cases vides du plateau en forme (clés r * N + c)
let clesSorties = 0, reveilsArretes = 0, reveilsCrees = 0;
let couacTouche = false;       // une fausse note a-t-elle été effacée pendant ce coup ?
let videosReveil = 0;         // vidéos « réveil » vues dans cette partie (à volonté)
let coupsJoues = 0;            // pour le robot de réglage des niveaux

const boardEl = () => $("#board");

function gemHtml(color, special) {
  const cls = color === RAINBOW ? "rainbow" : "c" + color;
  return `<div class="gem ${cls}${special ? " sp-" + special : ""}"><i>${color === RAINBOW ? "★" : GLYPHS[color]}</i></div>`;
}
const CLE_SVG = `<svg viewBox="0 0 40 80" aria-hidden="true"><path d="M20 77C13 78 12 71 17 70C21 69 22 74 19 75M21 76L19 10C19 3 26 2 26 9C26 17 13 24 11 35C9 46 16 54 24 53C31 52 32 42 26 40C19 38 15 44 18 49"/><circle cx="17.5" cy="72.5" r="3.2"/></svg>`;
/** Dessin des pièces qui ne sont pas des notes : boîte à musique, clé de sol, fausse note. */
function pieceHtml(kind, n = 1) {
  if (kind === "boite") return `<div class="boite n${n}"><i>♪&#xFE0E;</i>${n > 1 ? `<em>${n}</em>` : ""}</div>`;
  if (kind === "cle") return `<div class="cle">${CLE_SVG}</div>`;
  if (kind === "couac") return `<div class="couac"><i>?!</i></div>`;
  return "";
}
/** kind : undefined pour une note ; "boite", "cle" ou "couac" pour les autres pièces (sans couleur). */
function makeTile(color, special = null, kind = undefined) {
  const t = { id: nextId++, color: kind ? null : color, special, kind, el: document.createElement("div") };
  if (kind === "boite") t.n = 1;
  t.el.className = "tile" + (kind ? " piece piece-" + kind : "");
  t.el.innerHTML = `<div class="wrap"></div>`;
  renderTile(t);
  boardEl().appendChild(t.el);
  return t;
}
function renderTile(t) {
  t.el.firstChild.innerHTML = t.kind ? pieceHtml(t.kind, t.n)
    : gemHtml(t.color, t.special) + (t.reveil || t.sonne ? `<span class="reveil-badge${t.reveil <= 2 ? " urgent" : ""}">${t.sonne ? "!" : t.reveil}</span>` : "");
  t.el.classList.toggle("reveil", !!(t.reveil || t.sonne) && !t.kind);
  renderGel(t);
}
/** Note gelée : t.gel = couches de glace restantes (2 = glace épaisse). Elle ne s'échange pas. */
const gelee = (t) => !!(t && t.gel > 0);
/** Boîte à musique ou fausse note : ne s'échange pas, ne tombe pas, s'efface par un alignement voisin. */
const bloqueur = (t) => !!(t && (t.kind === "boite" || t.kind === "couac"));
/** Pièce qui reste à sa place quand le plateau tombe (les notes au-dessus passent à travers). */
const fixe = (t) => gelee(t) || bloqueur(t);
const echangeable = (t) => !!t && !fixe(t);
const jouable = (r, c) => inside(r, c) && !trous.has(key(r, c));
function renderGel(t) {
  t.el.classList.toggle("gel", gelee(t));
  t.el.classList.toggle("gel2", t.gel >= 2);
}
function place(t, r, c, dur = T_SWAP) {
  t.el.style.transitionDuration = dur + "ms";
  t.el.style.transform = `translate(${c * cell}px, ${r * cell}px)`;
}
function flash(t, cls, ms) {
  t.el.classList.remove(cls);
  void t.el.offsetWidth;
  t.el.classList.add(cls);
  setTimeout(() => t.el.classList.remove(cls), ms);
}
function cellCenter(r, c) {
  const b = boardEl().getBoundingClientRect();
  return [b.left + (c + 0.5) * cell, b.top + (r + 0.5) * cell];
}
function randColor() { return Math.floor(Math.random() * level.colors); }

/* ---------------------------------------------------------------------- */
/* Détection des alignements                                              */
/* ---------------------------------------------------------------------- */
function colorAt(r, c) {
  const t = inside(r, c) && grid[r][c];
  return t ? t.color : null;
}
/** Alignements de 3+ pour une fonction get(r, c) → couleur | null. */
function runsOf(get) {
  const runs = [];
  for (const horiz of [true, false]) {
    for (let a = 0; a < N; a++) {
      let b = 0;
      while (b < N) {
        const col = horiz ? get(a, b) : get(b, a);
        let e = b + 1;
        while (e < N && col !== null && col !== RAINBOW && (horiz ? get(a, e) : get(e, a)) === col) e++;
        if (col !== null && col !== RAINBOW && e - b >= 3) {
          const cells = [];
          for (let i = b; i < e; i++) cells.push(horiz ? [a, i] : [i, a]);
          runs.push({ dir: horiz ? "h" : "v", cells, color: col });
        }
        b = e;
      }
    }
  }
  return runs;
}
const findRuns = () => runsOf(colorAt);

/** Vrai si poser `color` en (r, c) créerait un alignement avec les voisins existants. */
function wouldMatch(get, r, c, color) {
  const same = (rr, cc) => inside(rr, cc) && get(rr, cc) === color;
  let h = 1, v = 1;
  for (let x = c - 1; same(r, x); x--) h++;
  for (let x = c + 1; same(r, x); x++) h++;
  for (let y = r - 1; same(y, c); y--) v++;
  for (let y = r + 1; same(y, c); y++) v++;
  return h >= 3 || v >= 3;
}
function safeColor(r, c) {
  const options = [];
  for (let k = 0; k < level.colors; k++) if (!wouldMatch(colorAt, r, c, k)) options.push(k);
  return options.length ? options[Math.floor(Math.random() * options.length)] : randColor();
}

function groupRuns(runs) {
  const groups = [];
  for (const run of runs) {
    const ks = new Set(run.cells.map(([r, c]) => key(r, c)));
    const hits = groups.filter((g) => [...ks].some((k) => g.keys.has(k)));
    const merged = { runs: [run], keys: ks };
    for (const g of hits) {
      merged.runs.push(...g.runs);
      g.keys.forEach((k) => merged.keys.add(k));
      groups.splice(groups.indexOf(g), 1);
    }
    groups.push(merged);
  }
  return groups;
}

/** Ce qu'il faut effacer, et les tuiles spéciales à créer. */
function analyseMatches(swapCells) {
  const runs = findRuns();
  if (!runs.length) return null;
  const clear = new Set();
  const creations = [];
  for (const g of groupRuns(runs)) {
    g.keys.forEach((k) => clear.add(k));
    const maxLen = Math.max(...g.runs.map((r) => r.cells.length));
    const hasH = g.runs.some((r) => r.dir === "h"), hasV = g.runs.some((r) => r.dir === "v");
    let special = null;
    if (maxLen >= 5) special = "rainbow";
    else if (hasH && hasV) special = "bomb";
    else if (maxLen === 4) special = g.runs[0].dir;
    if (!special) continue;
    let pos = swapCells && swapCells.find(([r, c]) => g.keys.has(key(r, c)));
    if (!pos && special === "bomb") {
      const counts = {};
      g.runs.forEach((run) => run.cells.forEach(([r, c]) => (counts[key(r, c)] = (counts[key(r, c)] || 0) + 1)));
      const k = Object.keys(counts).find((k) => counts[k] > 1);
      if (k !== undefined) pos = [Math.floor(k / N), k % N];
    }
    if (pos && gelee(grid[pos[0]][pos[1]])) pos = null;
    if (!pos) {
      const libres = [...g.keys].filter((k) => !gelee(grid[Math.floor(k / N)][k % N]));
      if (!libres.length) continue;
      const longest = g.runs.reduce((a, b) => (b.cells.length > a.cells.length ? b : a));
      pos = longest.cells[Math.floor(longest.cells.length / 2)];
      if (gelee(grid[pos[0]][pos[1]])) { const k = libres[0]; pos = [Math.floor(k / N), k % N]; }
    }
    creations.push({ r: pos[0], c: pos[1], special, color: special === "rainbow" ? RAINBOW : g.runs[0].color, from: [...g.keys] });
  }
  return { clear, creations };
}

/* ---------------------------------------------------------------------- */
/* Effets des tuiles spéciales                                            */
/* ---------------------------------------------------------------------- */
function forEachTile(fn) {
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (grid[r][c]) fn(grid[r][c], r, c);
}
function mostCommonColor() {
  const n = {};
  forEachTile((t) => { if (t.color !== RAINBOW && t.color !== null) n[t.color] = (n[t.color] || 0) + 1; });
  const best = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
  return best === undefined ? 0 : +best;
}
function area(r, c, rad, out) {
  for (let i = r - rad; i <= r + rad; i++) for (let j = c - rad; j <= c + rad; j++) if (inside(i, j)) out.push([i, j]);
}
function effectCells(t, r, c) {
  const out = [];
  if (t.special === "h") { for (let i = 0; i < N; i++) out.push([r, i]); beam("h", r, t.color); Sound.special(); }
  else if (t.special === "v") { for (let i = 0; i < N; i++) out.push([i, c]); beam("v", c, t.color); Sound.special(); }
  else if (t.special === "bomb") { area(r, c, 1, out); blast(r, c, 1); Sound.boom(); shake(); }
  else if (t.special === "rainbow") {
    const col = mostCommonColor();
    forEachTile((u, rr, cc) => { if (u.color === col) { out.push([rr, cc]); zap(r, c, rr, cc, col); } });
    Sound.special();
  }
  return out;
}
/** Étend l'ensemble effacé en déclenchant les tuiles spéciales touchées. */
function expand(set) {
  const queue = [...set];
  while (queue.length) {
    const k = queue.pop();
    const r = Math.floor(k / N), c = k % N;
    const t = grid[r][c];
    if (!t || !t.special || t.triggered) continue;
    t.triggered = true;
    for (const [rr, cc] of effectCells(t, r, c)) {
      const kk = key(rr, cc);
      if (!set.has(kk)) { set.add(kk); queue.push(kk); }
    }
  }
  return set;
}

/* Effets visuels sur le plateau */
function beam(dir, i, color) {
  const b = document.createElement("div");
  b.className = "beam beam-" + dir;
  b.style.setProperty("--beam", color >= 0 ? PALETTE[color] : "#fff");
  if (dir === "h") b.style.top = i * cell + "px"; else b.style.left = i * cell + "px";
  boardEl().appendChild(b);
  setTimeout(() => b.remove(), 700);
}
function blast(r, c, rad) {
  const b = document.createElement("div");
  b.className = "blast";
  const s = (rad * 2 + 1) * cell;
  Object.assign(b.style, { width: s + "px", height: s + "px", left: (c - rad) * cell + "px", top: (r - rad) * cell + "px" });
  boardEl().appendChild(b);
  setTimeout(() => b.remove(), 700);
}
function zap(r1, c1, r2, c2, col) {
  const z = document.createElement("div");
  z.className = "zap";
  const dx = (c2 - c1) * cell, dy = (r2 - r1) * cell;
  Object.assign(z.style, {
    left: (c1 + 0.5) * cell + "px", top: (r1 + 0.5) * cell + "px",
    width: Math.hypot(dx, dy) + "px", transform: `rotate(${Math.atan2(dy, dx)}rad)`,
  });
  z.style.setProperty("--beam", PALETTE[col]);
  boardEl().appendChild(z);
  setTimeout(() => z.remove(), 600);
}
function shake() {
  const w = $(".board-wrap");
  w.classList.remove("shake"); void w.offsetWidth; w.classList.add("shake");
}
function floatText(text, r, c, big = false) {
  const f = document.createElement("div");
  f.className = "float" + (big ? " big" : "");
  f.textContent = text;
  Object.assign(f.style, { left: (c + 0.5) * cell + "px", top: (r + 0.3) * cell + "px" });
  boardEl().appendChild(f);
  setTimeout(() => f.remove(), 1100);
}
function banner(text, cls = "") {
  const el = $("#cheer");
  el.textContent = text;
  el.className = cls;
  void el.offsetWidth;
  el.classList.add("show");
}

/* ---------------------------------------------------------------------- */
/* Effacement, gravité, cascades                                          */
/* ---------------------------------------------------------------------- */
async function clearCells(set, creations = []) {
  expand(set);
  let gained = 0, sumR = 0, sumC = 0, n = 0;
  // Boîtes et fausses notes : touchées par une tuile spéciale, ou par un alignement juste à côté.
  const touches = new Set();
  for (const k of set) {
    const r = Math.floor(k / N), c = k % N, t = grid[r][c];
    if (!t) continue;
    if (bloqueur(t)) { touches.add(k); continue; }
    if (t.kind) continue;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (bloqueur(inside(r + dr, c + dc) && grid[r + dr][c + dc])) touches.add(key(r + dr, c + dc));
  }
  for (const k of touches) {
    set.delete(k);
    const r = Math.floor(k / N), c = k % N, t = grid[r][c];
    const [x, y] = cellCenter(r, c);
    if (t.kind === "boite") {
      t.n--;
      gained += 40;
      if (t.n > 0) { renderTile(t); flash(t, "crack", 500); FX.burst(x, y, "#d9a066", { count: 7, power: 0.7 }); continue; }
      FX.burst(x, y, "#e7b77c", { count: 14, power: 1.1 });
      Sound.match(2);
    } else { couacTouche = true; gained += 60; FX.burst(x, y, "#b9b0c4", { count: 12, power: 1 }); }
    t.el.classList.add("pop");
    const el = t.el;
    setTimeout(() => el.remove(), T_POP + 120);
    grid[r][c] = null;
  }
  // Les notes qui forment une tuile spéciale glissent vers sa case avant de disparaître.
  const target = {};
  for (const cr of creations) for (const k of cr.from) target[k] = [cr.r, cr.c];
  for (const k of set) {
    const r = Math.floor(k / N), c = k % N;
    const t = grid[r][c];
    if (!t || t.kind === "cle") continue; // une clé de sol ne s'efface pas : elle sort par le bas
    if (gelee(t)) { degeler(t, r, c); gained += 40; continue; }
    if (t.reveil) { reveilsArretes++; t.reveil = 0; floatText("Réveil arrêté !", r, c); }
    if (t.color !== RAINBOW && level.collect[t.color] !== undefined) {
      collected[t.color] = (collected[t.color] || 0) + 1;
      flyToGoal(t.color, r, c);
    }
    gained += t.special ? 150 : 60;
    sumR += r; sumC += c; n++;
    const el = t.el;
    if (target[k]) {
      place(t, target[k][0], target[k][1], 220);
      el.classList.add("merge");
    } else {
      const delay = Math.random() * 70;
      setTimeout(() => {
        el.classList.add("pop");
        const [x, y] = cellCenter(r, c);
        FX.burst(x, y, t.color >= 0 ? PALETTE[t.color] : "#ffffff", { count: t.special ? 18 : 9, power: t.special ? 1.4 : 1 });
      }, delay);
    }
    setTimeout(() => el.remove(), T_POP + 120);
    grid[r][c] = null;
  }
  const points = gained * Math.max(1, combo);
  score += points;
  if (n) floatText("+" + fmt(points), sumR / n, sumC / n, points >= 1000);
  updateHud();
  await sleep(creations.length ? 240 : 0);
  for (const cr of creations) {
    if (grid[cr.r][cr.c]) continue;
    const t = makeTile(cr.color, cr.special);
    place(t, cr.r, cr.c, 0);
    flash(t, "born", 600);
    grid[cr.r][cr.c] = t;
    const [x, y] = cellCenter(cr.r, cr.c);
    FX.sparkle(x, y, 14);
  }
  if (creations.length) Sound.star();
  await sleep(T_POP);
}

/** Gravité. Dans chaque colonne, les pièces fixes (notes gelées, boîtes, fausses notes) et les cases
 *  vides restent en place : les notes au-dessus passent « à travers » pour combler les trous en dessous. */
async function gravity() {
  let longest = 0;
  const landed = [];
  for (let c = 0; c < N; c++) {
    const fentes = [];   // cases où une note peut se poser, de bas en haut
    for (let r = N - 1; r >= 0; r--) if (jouable(r, c) && !fixe(grid[r][c])) fentes.push(r);
    const mobiles = fentes.filter((r) => grid[r][c]).map((r) => [grid[r][c], r]);
    fentes.forEach((r) => (grid[r][c] = null));
    let k = 0;
    for (; k < mobiles.length; k++) {
      const [t, de] = mobiles[k], r = fentes[k];
      grid[r][c] = t;
      if (de !== r) {
        const d = T_FALL_BASE + T_FALL_ROW * (r - de);
        place(t, r, c, d);
        landed.push([t, d]);
        longest = Math.max(longest, d);
      }
    }
    const spawned = [];
    for (let j = 0; k < fentes.length; k++, j++) {
      const r = fentes[k];
      const col = tut ? safeColor(r, c) : randColor();
      const t = makeTile(col);
      nouveauReveil(t);
      place(t, -1 - j - 0.3, c, 0); // part au-dessus du plateau
      grid[r][c] = t;
      spawned.push([t, r, j]);
    }
    if (spawned.length) {
      boardEl().getBoundingClientRect();
      for (const [t, r, j] of spawned) {
        const d = T_FALL_BASE + T_FALL_ROW * (r + 1.3 + j);
        place(t, r, c, d);
        landed.push([t, d]);
        longest = Math.max(longest, d);
      }
    }
  }
  for (const [t, d] of landed) setTimeout(() => flash(t, "land", 320), d);
  await sleep(longest + 60);
}
/** Gravité, puis sortie des clés de sol arrivées en bas (et de nouveau la gravité). */
async function tomber() {
  await gravity();
  while (sortieCles()) await gravity();
}
/** Case de sortie des clés de sol dans chaque colonne : la plus basse où une note peut se poser. */
function caseSortie(c) {
  for (let r = N - 1; r >= 0; r--) if (jouable(r, c) && !fixe(grid[r][c])) return r;
  return -1;
}
function sortieCles() {
  let n = 0;
  for (let c = 0; c < N; c++) {
    const r = caseSortie(c), t = r >= 0 && grid[r][c];
    if (!t || t.kind !== "cle") continue;
    clesSorties++; n++;
    score += 500;
    floatText("+500", r, c, true);
    const [x, y] = cellCenter(r, c);
    FX.sparkle(x, y, 18);
    Sound.star();
    t.el.classList.add("sortie");
    const el = t.el;
    setTimeout(() => el.remove(), 600);
    grid[r][c] = null;
  }
  if (n) updateHud();
  return n;
}
/** Réveils : une note qui arrive en haut peut être un réveil, tant que le niveau en prévoit. */
function nouveauReveil(t) {
  const R = level && level.reveils;
  if (!R || tut || reveilsCrees >= R.total) return;
  let presents = 0;
  forEachTile((u) => { if (u.reveil) presents++; });
  if (presents >= R.max || (presents > 0 && Math.random() > 0.12)) return;
  reveilsCrees++;
  t.reveil = R.temps;
  renderTile(t);
}

async function cascade(swapCells, maxVagues = Infinity) {
  combo = 0;
  for (let vague = 0; vague < maxVagues; vague++) {
    const res = analyseMatches(swapCells);
    if (!res) break;
    combo++;
    Sound.match(combo);
    if (combo >= 3) cheer(combo);
    await clearCells(res.clear, res.creations);
    await tomber();
    await sleep(T_PAUSE);
    swapCells = null;
  }
  if (maxVagues === Infinity && !findMove()) await shuffle(false);
}

function cheer(n) {
  const words = ["", "", "", "Joli !", "Super !", "Magnifique !", "Virtuose !", "Maestro !"];
  banner(words[Math.min(n, words.length - 1)]);
}

/* ---------------------------------------------------------------------- */
/* Coups possibles, indice, mélange                                       */
/* ---------------------------------------------------------------------- */
function swapInGrid(a, b) {
  const t = grid[a[0]][a[1]];
  grid[a[0]][a[1]] = grid[b[0]][b[1]];
  grid[b[0]][b[1]] = t;
}
function findMove() {
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++)
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const a = [r, c], b = [r + dr, c + dc];
        if (!inside(b[0], b[1])) continue;
        const ta = grid[r][c], tb = grid[b[0]][b[1]];
        if (!echangeable(ta) || !echangeable(tb)) continue;
        if (ta.color === RAINBOW || tb.color === RAINBOW || (ta.special && tb.special)) return [a, b];
        swapInGrid(a, b);
        const ok = findRuns().length > 0;
        swapInGrid(a, b);
        if (ok) return [a, b];
      }
  return null;
}

async function shuffle(manual) {
  banner(manual ? "Mélange !" : "Plus de coup possible : mélange !", manual ? "" : "small");
  for (let tries = 0; tries < 60; tries++) {
    const normals = [];
    forEachTile((t) => { if (!t.special && !t.kind && !gelee(t)) normals.push(t); });
    const colors = normals.map((t) => t.color);
    for (let i = colors.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [colors[i], colors[j]] = [colors[j], colors[i]];
    }
    normals.forEach((t, i) => (t.color = colors[i]));
    if (!findRuns().length && findMove()) break;
    if (tries === 59) normals.forEach((t) => (t.color = randColor()));
  }
  // Les notes s'envolent vers le centre puis reviennent à leur place.
  forEachTile((t) => { if (!fixe(t) && !t.kind) place(t, 3.5, 3.5, 320); });
  await sleep(360);
  forEachTile((t, r, c) => { if (!fixe(t) && !t.kind) { renderTile(t); place(t, r, c, 420); } });
  await sleep(480);
  if (findRuns().length) await cascade(null);
}

function clearHint() {
  clearTimeout(hintTimer);
  document.querySelectorAll(".tile.hint").forEach((e) => e.classList.remove("hint"));
}
function scheduleHint() {
  clearHint();
  if (ended || tut || btut) return;
  hintTimer = setTimeout(() => {
    if (busy || ended || tut) return;
    const m = findMove();
    if (m) m.forEach(([r, c]) => grid[r][c] && grid[r][c].el.classList.add("hint"));
  }, 7000);
}

/* ---------------------------------------------------------------------- */
/* Échange joué par le joueur                                             */
/* ---------------------------------------------------------------------- */
async function trySwap(a, b) {
  if (busy || ended || !inside(b[0], b[1])) return;
  const ta = grid[a[0]][a[1]], tb = grid[b[0]][b[1]];
  if (!ta || !tb) return;
  if (fixe(ta) || fixe(tb)) {
    for (const t of [ta, tb]) if (fixe(t)) flash(t, "nope", 400);
    Sound.bad();
    return;
  }
  if (tut && !tut.accepts(a, b)) { flash(ta, "nope", 400); Sound.bad(); return; }
  if (btut) { flash(ta, "nope", 400); return; }
  busy = true;
  clearHint();
  couacTouche = false;
  Sound.swap();
  swapInGrid(a, b);
  place(ta, b[0], b[1]); place(tb, a[0], a[1]);
  await sleep(T_SWAP);

  const both = ta.color === RAINBOW || tb.color === RAINBOW || (ta.special && tb.special);
  if (both) {
    moves--; coupsJoues++; updateHud();
    await specialCombo(ta, tb, b);
    await tomber();
    await cascade(null);
    await apresCoup();
  } else if (findRuns().length) {
    moves--; coupsJoues++; updateHud();
    await cascade([a, b]);
    await apresCoup();
  } else {
    Sound.bad();
    swapInGrid(a, b);
    place(ta, a[0], a[1]); place(tb, b[0], b[1]);
    await sleep(T_SWAP);
    flash(ta, "nope", 400); flash(tb, "nope", 400);
    busy = false;
    scheduleHint();
    return;
  }
  busy = false;
  if (tut) await tut.done();
  if (!reveilQuiSonne()) checkEnd();
  scheduleHint();
}

/* ---------------------------------------------------------------------- */
/* Après chaque coup : réveils, fausses notes, tapis roulants             */
/* ---------------------------------------------------------------------- */
async function apresCoup() {
  if (tut) return;
  forEachTile((t) => {
    if (!t.reveil) return;
    t.reveil--;
    if (t.reveil <= 0) { t.reveil = 0; t.sonne = true; }
    renderTile(t);
    if (t.reveil <= 2) flash(t, "nope", 400);
  });
  if (level.couacs && !couacTouche) await etendreCouac();
  if (level.tapis) {
    await sleep(120);
    for (const [ligne, sens] of Object.entries(level.tapis)) decaler(+ligne, sens);
    await sleep(T_SWAP + 60);
    await cascade(null);
  }
}
/** Une fausse note gagne une case voisine (une note ordinaire) quand aucune n'a été effacée pendant le coup. */
async function etendreCouac() {
  const options = [];
  forEachTile((t, r, c) => {
    if (t.kind !== "couac") return;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const u = inside(r + dr, c + dc) && grid[r + dr][c + dc];
      if (u && !u.kind && !u.special && !u.reveil && !gelee(u) && u.color !== RAINBOW) options.push([r + dr, c + dc]);
    }
  });
  if (!options.length) return;
  const [r, c] = options[Math.floor(Math.random() * options.length)];
  const ancienne = grid[r][c];
  ancienne.el.remove();
  const t = makeTile(null, null, "couac");
  place(t, r, c, 0);
  grid[r][c] = t;
  flash(t, "born", 600);
  Sound.bad();
  floatText("Couac !", r, c);
  updateHud();
  await sleep(450);
  if (!findMove()) await shuffle(false);
}
/** Tapis roulant : la rangée avance d'une case ; la note qui sort d'un côté revient de l'autre. */
function decaler(r, sens) {
  const ligne = grid[r].slice();
  if (ligne.some((t) => !t || fixe(t))) return; // jamais de pièce fixe sur un tapis (levels.js l'évite)
  for (let c = 0; c < N; c++) {
    const d = (c + sens + N) % N, t = ligne[c];
    grid[r][d] = t;
    const saute = (sens > 0 && c === N - 1) || (sens < 0 && c === 0);
    if (saute) {
      place(t, r, d, 0);
      t.el.classList.remove("revient"); void t.el.offsetWidth; t.el.classList.add("revient");
    } else place(t, r, d, T_SWAP);
  }
}
/** Un réveil arrivé à 0 sonne : la partie s'arrête (une vidéo le relance, autant de fois qu'on veut). */
function reveilQuiSonne() {
  if (ended || tut || !level.reveils) return false;
  let sonne = null;
  forEachTile((t, r, c) => { if (t.sonne && !sonne) sonne = [t, r, c]; });
  if (!sonne) return false;
  ended = true;
  clearHint();
  issue = "plusDeCoups";
  Stats.echec({ score, reason: "reveil" });
  Sound.lose();
  shake();
  modal(`<h2>Le réveil a sonné !</h2>
    <div class="intro-art"><div class="demo">${gemHtml(sonne[0].color)}</div></div>
    <p>Aligne les réveils avant que leur compte arrive à 0.</p>
    <p>${videosReveil ? "Encore une courte vidéo" : "Regarde une courte vidéo"} pour <b>remonter tous les réveils de 5</b> et continuer.</p>
    <button class="kit-btn big reward" data-act="reward">${ICONS.video} Continuer</button>
    <button class="kit-btn ghost" data-act="giveup">Abandonner</button>`, async (act) => {
    if (act === "reward" && (await Ads.rewarded("reveil"))) {
      videosReveil++;
      forEachTile((t) => { if (t.sonne || t.reveil) { t.sonne = false; t.reveil = (t.reveil || 0) + 5; renderTile(t); } });
      ended = false; issue = null; updateHud(); scheduleHint();
      banner("+5 au réveil !");
      return;
    }
    if (act === "reward") { ended = false; reveilQuiSonne(); return; }
    Stats.quitter("giveup");
    loseLife();
    issue = "perdu";
    onLose();
  });
  return true;
}

/** Deux tuiles spéciales échangées l'une avec l'autre (ou une étoile avec une note). */
async function specialCombo(ta, tb, at) {
  combo = 1;
  const [r, c] = at;
  const set = new Set();
  ta.triggered = tb.triggered = true;
  forEachTile((u, rr, cc) => { if (u === ta || u === tb) set.add(key(rr, cc)); });
  const rainbow = ta.color === RAINBOW ? ta : tb.color === RAINBOW ? tb : null;
  const other = rainbow === ta ? tb : ta;
  Sound.special();

  if (rainbow && other.color === RAINBOW) {
    banner("Fortissimo !");
    forEachTile((t, rr, cc) => set.add(key(rr, cc)));
    blast(3.5, 3.5, 4); shake(); Sound.boom();
  } else if (rainbow) {
    const col = other.color ?? mostCommonColor(); // étoile échangée avec une clé de sol
    forEachTile((t, rr, cc) => {
      if (t.color !== col || t === other) return;
      if (other.special && !gelee(t)) { t.special = other.special === "bomb" ? "bomb" : Math.random() < 0.5 ? "h" : "v"; renderTile(t); }
      t.el.classList.add("glow");
      zap(r, c, rr, cc, col);
      set.add(key(rr, cc));
    });
    await sleep(other.special ? 650 : 350);
  } else {
    const kinds = [ta.special, tb.special];
    const out = [];
    if (kinds.includes("bomb") && (kinds.includes("h") || kinds.includes("v"))) {
      for (let d = -1; d <= 1; d++) {
        for (let i = 0; i < N; i++) { if (inside(r + d, i)) out.push([r + d, i]); if (inside(i, c + d)) out.push([i, c + d]); }
        if (inside(r + d, 0)) beam("h", r + d, ta.color);
        if (inside(0, c + d)) beam("v", c + d, ta.color);
      }
      shake();
    } else if (kinds[0] === "bomb" && kinds[1] === "bomb") {
      area(r, c, 2, out); blast(r, c, 2); shake(); Sound.boom();
    } else {
      for (let i = 0; i < N; i++) { out.push([r, i]); out.push([i, c]); }
      beam("h", r, ta.color); beam("v", c, tb.color);
    }
    out.forEach(([rr, cc]) => set.add(key(rr, cc)));
  }
  await clearCells(set);
}

/* ---------------------------------------------------------------------- */
/* Bonus                                                                  */
/* ---------------------------------------------------------------------- */
// target : le bonus s'utilise en touchant une case du plateau après l'avoir choisi.
const BOOSTERS = {
  hammer:  { name: "Marteau", icon: "hammer", target: true, aim: "Touche la note à casser",
             desc: "Casse <b>la note de ton choix</b>. Parfait pour débloquer un coin difficile." },
  bomb:    { name: "Bombe", icon: "bomb", target: true, aim: "Touche la case où poser la bombe",
             desc: "Pose une <b>bombe où tu veux</b> : elle fait exploser les 9 notes autour d'elle." },
  star:    { name: "Étoile", icon: "wand", target: true, aim: "Touche une note : toute sa couleur disparaît",
             desc: "Touche une note : <b>toutes les notes de sa couleur</b> disparaissent du plateau." },
  shuffle: { name: "Mélange", icon: "shuffle", target: false,
             desc: "<b>Redistribue toutes les notes</b> quand tu ne vois plus de bon coup." },
  moves:   { name: "+3 coups", icon: "clock", target: false,
             desc: "Ajoute <b>3 coups</b> au niveau en cours. Idéal quand tu es tout près du but." },
};
const BOOSTER_KEYS = Object.keys(BOOSTERS);
let btut = null; // tutoriel des bonus en cours

async function useTargeted(kind, r, c) {
  booster = null;
  save.boosters[kind]--; persist();
  Stats.compter("boosters"); Stats.track("booster_used", { kind, level: level.number });
  updateBoosters();
  busy = true;
  clearHint();
  const t = grid[r][c];
  const set = new Set();
  combo = 1;
  if (kind === "hammer") {
    if (t) flash(t, "smash", 300);
    await sleep(220);
    Sound.boom(); shake();
    set.add(key(r, c));
  } else if (kind === "bomb") {
    if (t && !gelee(t) && !t.kind) { t.special = "bomb"; renderTile(t); flash(t, "born", 500); }
    Sound.star();
    await sleep(550);
    const out = []; area(r, c, 1, out);
    out.forEach(([rr, cc]) => set.add(key(rr, cc)));
    if (t && t.special) t.triggered = true;
    blast(r, c, 1); Sound.boom(); shake();
  } else if (kind === "star") {
    const col = t && !t.kind && t.color !== RAINBOW ? t.color : mostCommonColor();
    Sound.special();
    forEachTile((u, rr, cc) => {
      if (u.color !== col) return;
      u.el.classList.add("glow");
      zap(r, c, rr, cc, col);
      set.add(key(rr, cc));
    });
    await sleep(450);
  }
  await clearCells(set);
  await tomber();
  await cascade(null);
  busy = false;
  if (btut) btut.signal("used");
  checkEnd();
  scheduleHint();
}

function boosterCard(kind, { first = false } = {}) {
  const b = BOOSTERS[kind];
  return `<div class="kit-fenetre-icone booster-icon">${ICONS[b.icon]}</div><h2>${b.name}</h2><p>${b.desc}</p>
    ${first ? `<p class="muted">Les bonus ne coûtent <b>aucun coup</b>.</p>` : ""}`;
}

async function onBooster(kind) {
  if (busy || ended || tut) return;
  if (btut && btut.allowed !== kind) return;
  Sound.tap();
  const b = BOOSTERS[kind];
  if (booster === kind) { booster = null; updateBoosters(); return; } // second appui : annule
  if (save.boosters[kind] <= 0) {
    modal(`${boosterCard(kind)}
      <p>Tu n'en as plus. Regarde une courte vidéo pour en obtenir un, ou choisis un lot dans la boutique.</p>
      <button class="kit-btn big reward" data-act="reward">${ICONS.video} Obtenir 1 ${b.name.toLowerCase()}</button>
      <button class="kit-btn" data-act="shop">${ICONS.cart} Voir les lots de bonus</button>
      <button class="kit-btn ghost" data-act="close">Non merci</button>`, async (act) => {
      if (act === "reward" && (await Ads.rewarded("bonus"))) {
        save.boosters[kind]++; persist(); updateBoosters();
        Sound.gift();
      }
      if (act === "shop") openShop("game");
    });
    return;
  }
  // Première utilisation : on explique le bonus avant de l'utiliser.
  if (!save.boosterSeen[kind] && !btut) {
    const go = await new Promise((done) => modal(`${boosterCard(kind, { first: true })}
      <button class="kit-btn big" data-act="use">Utiliser</button><button class="kit-btn ghost" data-act="close">Plus tard</button>`,
      (act) => done(act === "use")));
    save.boosterSeen[kind] = true; persist();
    if (!go) return;
  }
  if (b.target) {
    booster = kind;
    updateBoosters();
    if (btut) btut.signal("armed");
    return;
  }
  save.boosters[kind]--; persist(); updateBoosters();
  Stats.compter("boosters"); Stats.track("booster_used", { kind, level: level.number });
  if (kind === "shuffle") {
    busy = true;
    await shuffle(true);
    busy = false;
  } else if (kind === "moves") {
    moves += 3;
    updateHud();
    banner("+3 coups !");
    Sound.gift();
    const m = $("#moves-badge");
    m.classList.remove("flash"); void m.offsetWidth; m.classList.add("flash");
  }
  if (btut) btut.signal("used");
  scheduleHint();
}
function updateBoosters() {
  for (const k of BOOSTER_KEYS) {
    const el = document.querySelector(`[data-booster="${k}"]`);
    if (!el) continue;
    const n = save.boosters[k] || 0;
    el.querySelector(".count").textContent = n > 0 ? n : "+";
    el.classList.toggle("empty", n <= 0);
    el.classList.toggle("armed", booster === k);
  }
  boardEl().classList.toggle("aim", !!booster);
  const hint = $("#aim-hint");
  if (booster) {
    hint.innerHTML = `<span class="aim-icon">${ICONS[BOOSTERS[booster].icon]}</span><span>${BOOSTERS[booster].aim}</span>
      <button id="aim-cancel" aria-label="Annuler">${ICONS.close}</button>`;
    hint.hidden = false;
    $("#aim-cancel").onclick = () => { Sound.tap(); booster = null; updateBoosters(); };
  } else hint.hidden = true;
}

/** Bonus gagnés en jouant : 3 étoiles pour la première fois, et un coffre tous les 5 niveaux (convention du kit). */
function levelRewards(prevStars, stars) {
  return inventaire.recompensesNiveau({ numero: level.number, etoilesAvant: prevStars, etoiles: stars });
}

/* ---------------------------------------------------------------------- */
/* Tutoriel des bonus (niveau 3)                                          */
/* ---------------------------------------------------------------------- */
async function runBoosterTutorial() {
  openTutLayer();
  let waiter = null;
  btut = {
    allowed: null,
    signal(ev) { if (waiter && waiter.ev === ev) { const w = waiter; waiter = null; w.res(); } },
  };
  const waitFor = (ev) => new Promise((res) => (waiter = { ev, res }));
  const bar = $(".boosters").getBoundingClientRect();
  spotlight(bar);
  await bubble(`Voici tes <b>bonus</b> ! Ils t'aident quand tu es coincé, et ils ne coûtent <b>aucun coup</b>.<br>Découvrons-les un par un.`,
    { near: bar, button: "Suite" });
  for (const k of BOOSTER_KEYS) {
    const el = document.querySelector(`[data-booster="${k}"]`);
    const r = el.getBoundingClientRect();
    spotlight(r);
    el.classList.add("tut-focus");
    await bubble(`<span class="tut-bicon">${ICONS[BOOSTERS[k].icon]}</span><b>${BOOSTERS[k].name}</b><br>${BOOSTERS[k].desc}`, { near: r, button: "Suite" });
    el.classList.remove("tut-focus");
    save.boosterSeen[k] = true;
  }
  // Essai guidé avec la bombe (offerte).
  save.boosters.bomb++; persist(); updateBoosters();
  const bomb = document.querySelector('[data-booster="bomb"]');
  const br = bomb.getBoundingClientRect();
  spotlight(br);
  btut.allowed = "bomb";
  bubble(`On t'offre une <b>bombe</b> pour essayer.<br>Touche le bouton <b>Bombe</b>.`, { near: br });
  await waitFor("armed");
  const board = $(".board-frame").getBoundingClientRect();
  spotlight(board);
  bubble(`Maintenant, touche <b>n'importe quelle case</b> du plateau pour y poser la bombe.`, { near: { top: board.top, height: 0 } });
  await waitFor("used");
  btut.allowed = null;
  spotlight(null);
  await bubble(`Boum ! 💥<br><b>Comment gagner des bonus ?</b><ul class="tut-list">
    <li><span class="tut-ico">${ICONS.gift}</span><span>le <b>cadeau du jour</b>, sur l'accueil ;</span></li>
    <li><span class="tut-ico">${ICONS.star}</span><span>finir un niveau avec <b>3 étoiles</b> ;</span></li>
    <li><span class="tut-ico">${ICONS.chest}</span><span>un <b>coffre tous les 5 niveaux</b> ;</span></li>
    <li><span class="tut-ico">${ICONS.cart}</span><span>des <b>lots de bonus</b> dans la boutique.</span></li></ul>`, { button: "Jouer" });
  Tutoriel.fermer();
  btut = null;
  save.boosterTutoDone = true;
  Stats.track("booster_tutorial_done", {});
  persist();
  checkEnd();
  scheduleHint();
}

/* ---------------------------------------------------------------------- */
/* Saisie : glisser, ou toucher deux notes voisines                       */
/* ---------------------------------------------------------------------- */
let drag = null, selected = null;

function cellFromEvent(e) {
  const rect = boardEl().getBoundingClientRect();
  const c = Math.floor((e.clientX - rect.left) / cell), r = Math.floor((e.clientY - rect.top) / cell);
  return inside(r, c) ? [r, c] : null;
}
function setSelected(p) {
  document.querySelectorAll(".tile.selected").forEach((e) => e.classList.remove("selected"));
  selected = p;
  if (p && grid[p[0]][p[1]]) { grid[p[0]][p[1]].el.classList.add("selected"); Sound.tap(); }
}
function bindInput() {
  const b = boardEl();
  b.addEventListener("pointerdown", (e) => {
    Sound.unlock();
    if (busy || ended) return;
    const p = cellFromEvent(e);
    if (!p) return;
    if (booster) { if (jouable(p[0], p[1])) useTargeted(booster, p[0], p[1]); return; }
    drag = { p, x: e.clientX, y: e.clientY, done: false };
    try { b.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
  });
  b.addEventListener("pointermove", (e) => {
    if (!drag || drag.done) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < cell * 0.3) return;
    drag.done = true;
    const [r, c] = drag.p;
    const target = Math.abs(dx) > Math.abs(dy) ? [r, c + Math.sign(dx)] : [r + Math.sign(dy), c];
    setSelected(null);
    trySwap(drag.p, target);
  });
  b.addEventListener("pointerup", () => {
    if (!drag) return;
    if (!drag.done) {
      const p = drag.p;
      if (selected && Math.abs(selected[0] - p[0]) + Math.abs(selected[1] - p[1]) === 1) {
        const s = selected; setSelected(null); trySwap(s, p);
      } else if (selected && selected[0] === p[0] && selected[1] === p[1]) setSelected(null);
      else setSelected(p);
    }
    drag = null;
  });
  b.addEventListener("pointercancel", () => (drag = null));
}

/* ====================================================================== */
/* Tutoriel interactif (niveau 1)                                         */
/* ====================================================================== */
// Plateau du tutoriel : couleurs imposées pour 3 coups guidés, le reste est tiré au hasard
// puis vérifié par simulation pour que chaque étape se passe exactement comme prévu.
const TUT_FIXED = {
  "6,0": 0, "6,1": 0, "5,2": 0, "6,2": 1,                       // étape 1 : aligner 3
  "3,4": 2, "3,5": 2, "3,7": 2, "2,6": 2, "3,6": 3,              // étape 2 : aligner 4 → ligne
  "4,6": 2, "5,5": 2, "5,6": 1,                                  // étape 3 : déclencher la ligne
};
function tutorialColors() {
  for (let attempt = 0; attempt < 400; attempt++) {
    const g = Array.from({ length: N }, () => Array(N).fill(null));
    const get = (r, c) => (inside(r, c) ? g[r][c] : null);
    for (const [k, v] of Object.entries(TUT_FIXED)) { const [r, c] = k.split(",").map(Number); g[r][c] = v; }
    let ok = true;
    for (let r = 0; r < N && ok; r++)
      for (let c = 0; c < N; c++) {
        if (g[r][c] !== null) continue;
        const opts = [0, 1, 2, 3].filter((k) => !wouldMatch(get, r, c, k));
        if (!opts.length) { ok = false; break; }
        g[r][c] = opts[Math.floor(Math.random() * opts.length)];
      }
    if (!ok || runsOf(get).length) continue;
    if (simulateTutorial(g)) return g;
  }
  return null;
}
function simulateTutorial(g0) {
  const g = g0.map((row) => row.slice());
  const get = (r, c) => (inside(r, c) ? g[r][c] : null);
  const sw = (a, b) => { const t = g[a[0]][a[1]]; g[a[0]][a[1]] = g[b[0]][b[1]]; g[b[0]][b[1]] = t; };
  const fall = () => {
    for (let c = 0; c < N; c++) {
      const col = [];
      for (let r = N - 1; r >= 0; r--) if (g[r][c] !== null) col.push(g[r][c]);
      for (let r = N - 1, i = 0; r >= 0; r--, i++) g[r][c] = i < col.length ? col[i] : null;
    }
  };
  // Étape 1
  sw([5, 2], [6, 2]);
  let runs = runsOf(get);
  if (runs.length !== 1 || runs[0].cells.length !== 3) return false;
  runs[0].cells.forEach(([r, c]) => (g[r][c] = null));
  fall();
  if (runsOf(get).length) return false;
  // Étape 2
  sw([2, 6], [3, 6]);
  runs = runsOf(get);
  if (runs.length !== 1 || runs[0].cells.length !== 4 || runs[0].dir !== "h") return false;
  runs[0].cells.forEach(([r, c]) => (g[r][c] = r === 3 && c === 6 ? 2 : null));
  fall();
  if (runsOf(get).length) return false;
  // Étape 3
  if (g[3][6] !== 2 || g[4][6] !== 2) return false;
  sw([5, 5], [5, 6]);
  runs = runsOf(get);
  return runs.length === 1 && runs[0].dir === "v" && runs[0].cells.some(([r, c]) => r === 3 && c === 6);
}

function cellsRect(cells) {
  const b = boardEl().getBoundingClientRect();
  const rs = cells.map((p) => p[0]), cs = cells.map((p) => p[1]);
  const r0 = Math.min(...rs), r1 = Math.max(...rs), c0 = Math.min(...cs), c1 = Math.max(...cs);
  return { left: b.left + c0 * cell, top: b.top + r0 * cell, width: (c1 - c0 + 1) * cell, height: (r1 - r0 + 1) * cell };
}
const spotlight = (rect, round) => Tutoriel.projecteur(rect, round);
const bubble = (html, { near, button } = {}) => Tutoriel.bulle(html, { pres: near, bouton: button });
function showHand(from, to) {
  if (!from) { Tutoriel.main(null); return; }
  const [x1, y1] = cellCenter(...from), [x2, y2] = cellCenter(...to);
  Tutoriel.main({ x: x1, y: y1 }, { x: x2, y: y2 });
}
/** Ouvre le calque du tutoriel, avec le cadre d'alignement propre à Mélo Pop. */
function openTutLayer() {
  Tutoriel.ouvrir();
  Tutoriel.calque.appendChild($("#tut-run"));
}

/** Entoure l'alignement que le coup va former, et fait briller les notes déjà en place. */
function showRun(run, partners) {
  const el = $("#tut-run");
  document.querySelectorAll(".tile.tut-partner").forEach((e) => e.classList.remove("tut-partner"));
  if (!run) { el.hidden = true; return; }
  const r = cellsRect(run);
  Object.assign(el.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
  el.querySelector("b").textContent = run.length;
  el.hidden = false;
  el.classList.remove("in"); void el.offsetWidth; el.classList.add("in");
  for (const [rr, cc] of partners) grid[rr][cc] && grid[rr][cc].el.classList.add("tut-partner");
}
const g = (c, sp) => `<span class="tut-gem">${gemHtml(c, sp)}</span>`;

async function runTutorial() {
  openTutLayer();
  const steps = [
    { info: "goal" },
    { info: "moves" },
    { move: [[5, 2], [6, 2]], run: [[6, 0], [6, 1], [6, 2]], partners: [[6, 0], [6, 1]],
      text: `Ces deux ${g(0)} se suivent : il leur manque une troisième.<br>
        Fais glisser la ${g(0)} du dessus <b>vers le bas</b> : avec <b>3 notes identiques alignées</b>, elles disparaissent et rapportent des points !` },
    { info: "score" },
    { move: [[2, 6], [3, 6]], run: [[3, 4], [3, 5], [3, 6], [3, 7]], partners: [[3, 4], [3, 5], [3, 7]],
      text: `Ici, il y a un trou entre les ${g(2)}.<br>Glisse la ${g(2)} du dessus <b>dans le trou</b> : <b>4 notes alignées</b> créent une note spéciale !` },
    { info: "line" },
    { move: [[5, 5], [5, 6]], run: [[3, 6], [4, 6], [5, 6]], partners: [[3, 6], [4, 6]],
      text: `Pour déclencher la note rayée, aligne-la avec deux ${g(2)}.<br>Glisse la ${g(2)} <b>vers la droite</b> pour compléter la colonne.` },
    { info: "end" },
  ];
  let resolveMove = null;
  tut = {
    allowed: null,
    accepts(a, b) {
      if (!this.allowed) return false;
      const [x, y] = this.allowed;
      const same = (p, q) => p[0] === q[0] && p[1] === q[1];
      return (same(a, x) && same(b, y)) || (same(a, y) && same(b, x));
    },
    async done() { if (resolveMove) { const r = resolveMove; resolveMove = null; r(); } },
  };
  for (const st of steps) {
    if (st.move) {
      tut.allowed = st.move;
      const rect = cellsRect([...st.run, ...st.move]);
      spotlight(rect);
      showRun(st.run, st.partners);
      showHand(...st.move);
      bubble(st.text, { near: rect });
      await new Promise((r) => (resolveMove = r));
      tut.allowed = null;
      showHand(null);
      showRun(null);
    } else if (st.info === "goal") {
      const rect = $(".goals-wrap").getBoundingClientRect();
      spotlight(rect);
      await bubble(`Bienvenue dans Mélo Pop !<br>Ton <b>objectif</b> est toujours affiché ici, en haut.<br>
        Pour ce premier niveau : <b>marque ${fmt(level.target)} points</b>.`, { near: rect, button: "Suite" });
    } else if (st.info === "moves") {
      const rect = $("#moves-badge").getBoundingClientRect();
      spotlight(rect, true);
      await bubble(`Tu as <b>${level.moves} coups</b> pour y arriver.<br>Chaque échange de notes utilise 1 coup.<br>
        <b>Pas de chrono</b> : prends tout ton temps pour réfléchir !`, { near: rect, button: "Suite" });
    } else if (st.info === "score") {
      const rect = $(".scorebar").getBoundingClientRect();
      spotlight(rect);
      await bubble(`Bravo ! Chaque alignement remplit cette barre.<br>Atteins le premier ${ICONS.star} pour gagner,
        les deux suivants pour un score parfait.`, { near: rect, button: "Suite" });
    } else if (st.info === "line") {
      const rect = cellsRect([[3, 6]]);
      spotlight(rect, true);
      await bubble("Voici une <b>note rayée</b> ! Quand elle est déclenchée, elle efface toute sa rangée.", { near: rect, button: "Suite" });
    } else if (st.info === "end") {
      spotlight(null);
      await bubble(`<b>Selon les niveaux, l'objectif change :</b><ul class="tut-list">
        <li><span class="tut-ico star-mini">${ICONS.star}</span><span>marquer un nombre de <b>points</b> ;</span></li>
        <li>${g(1)}<span><b>récolter</b> des notes d'une couleur ;</span></li>
        <li><span class="tut-ico ice-mini">❄&#xFE0E;</span><span><b>dégeler</b> les notes gelées.</span></li></ul>
        Il faut toujours réussir <b>avant la fin des coups</b>. Les coups restants deviennent des points bonus !`, { button: "Suite" });
      await bubble(`Dernières astuces :<ul class="tut-list">
        <li>${g(4, "bomb")}<span>5 notes en <b>L ou en T</b> → une bombe ;</span></li>
        <li>${g(RAINBOW)}<span><b>5 notes</b> en ligne → une étoile qui efface toute une couleur.</span></li></ul>
        À toi de jouer !`, { button: "Jouer" });
    }
  }
  Tutoriel.fermer();
  tut = null;
  save.tutorialDone = true;
  Stats.track("tutorial_done", { score });
  persist();
  scheduleHint();
  checkEnd();
}

/* ====================================================================== */
/* Interface : HUD, objectifs                                             */
/* ====================================================================== */
const STAR_STEPS = [1, 1.5, 2.2];
function starsFor(s) { return STAR_STEPS.filter((m) => s >= level.target * m).length; }

function goalsDone() {
  return goalList(level, true).every((g) => g.score || g.left === 0);
}
function compter(test) { let n = 0; if (grid.length) forEachTile((t) => { if (test(t)) n++; }); return n; }
function notesGelees() { return compter(gelee); }
const hasSideGoals = () => goalList(level, false).some((g) => !g.score);

/** Liste des objectifs d'un niveau : { id, icon, total, left, label } */
function goalList(lv, withProgress) {
  const out = [];
  for (const [col, n] of Object.entries(lv.collect)) {
    out.push({ id: "c" + col, color: +col, icon: `<span class="mini">${gemHtml(+col)}</span>`, total: n,
      left: withProgress ? Math.max(0, n - (collected[col] || 0)) : n, verb: "Récolte", what: "notes" });
  }
  if (lv.ice.length) {
    out.push({ id: "ice", icon: `<span class="mini ice-mini">❄&#xFE0E;</span>`, total: lv.ice.length,
      left: withProgress ? notesGelees() : lv.ice.length, verb: "Dégèle", what: "notes" });
  }
  if (lv.boites) {
    out.push({ id: "boites", icon: `<span class="mini piece-mini">${pieceHtml("boite")}</span>`, total: lv.boites.length,
      left: withProgress ? compter((t) => t.kind === "boite") : lv.boites.length, verb: "Ouvre", what: "boîtes à musique" });
  }
  if (lv.cles) {
    out.push({ id: "cles", icon: `<span class="mini piece-mini">${pieceHtml("cle")}</span>`, total: lv.cles.length,
      left: withProgress ? Math.max(0, lv.cles.length - clesSorties) : lv.cles.length, verb: "Fais descendre", what: "clés de sol" });
  }
  if (lv.couacs) {
    out.push({ id: "couacs", icon: `<span class="mini piece-mini">${pieceHtml("couac")}</span>`, total: lv.couacs.length,
      left: withProgress ? compter((t) => t.kind === "couac") : lv.couacs.length, verb: "Fais taire", what: "fausses notes" });
  }
  if (lv.reveils) {
    out.push({ id: "reveils", icon: `<span class="mini piece-mini reveil">${gemHtml(0)}<span class="reveil-badge">${lv.reveils.temps}</span></span>`, total: lv.reveils.total,
      left: withProgress ? Math.max(0, lv.reveils.total - reveilsArretes) : lv.reveils.total, verb: "Arrête", what: "réveils", m: true });
  }
  if (!out.length) {
    out.push({ id: "score", score: true, icon: `<span class="mini star-mini">${ICONS.star}</span>`, total: lv.target,
      left: withProgress ? Math.max(0, lv.target - score) : lv.target, verb: "Marque", what: "points" });
  }
  return out;
}
/** Phrase d'objectif, lisible d'un coup d'œil : « Récolte 15 ♪ », « Marque 3 000 points »… */
function goalSentence(lv) {
  return goalList(lv, false).map((gl) => gl.color !== undefined
    ? `<span class="gs-line">${gl.verb} <b>${gl.total}</b> ${gl.icon}</span>`
    : `<span class="gs-line">${gl.verb} <b>${fmt(gl.total)}</b> ${gl.what} ${gl.icon}</span>`).join("");
}
let prevGoals = {};
function goalChips(lv, withProgress) {
  return goalList(lv, withProgress).map((gl) => {
    const done = withProgress && gl.left === 0;
    const bump = withProgress && prevGoals[gl.id] !== undefined && prevGoals[gl.id] !== gl.left;
    if (withProgress) prevGoals[gl.id] = gl.left;
    const pctDone = Math.round(((gl.total - gl.left) / gl.total) * 100);
    const value = gl.score
      ? (withProgress ? `<b>${fmt(Math.min(score, gl.total))}</b><small>/ ${fmt(gl.total)}</small>` : `<b>${fmt(gl.total)}</b><small>points</small>`)
      : `<b>${done ? "✓" : gl.left}</b>${withProgress && !done ? `<small>${gl.m ? "restant" : "restante"}${gl.left > 1 ? "s" : ""}</small>` : ""}`;
    return `<div class="goal ${done ? "done" : ""} ${bump ? "bump" : ""}" ${gl.color !== undefined ? `data-goal="${gl.color}"` : ""}>
      ${gl.icon}<span class="goal-val">${value}</span>
      ${withProgress ? `<span class="goal-bar"><i style="width:${pctDone}%"></i></span>` : ""}</div>`;
  }).join("");
}

/** Grande carte « Objectif » au début du niveau, qui rejoint ensuite le bandeau du haut. */
async function goalSplash() {
  const el = $("#goal-splash");
  el.innerHTML = `<small class="kit-surtitre">Niveau ${level.number}</small><div class="gs-title">Objectif</div>
    <div class="gs-goals">${goalSentence(level)}</div><div class="gs-moves">en <b>${level.moves}</b> coups</div>`;
  el.hidden = false;
  el.className = "in";
  Sound.star();
  await sleep(2100);
  const from = el.getBoundingClientRect(), to = $(".goals-wrap").getBoundingClientRect();
  el.style.setProperty("--tx", to.left + to.width / 2 - (from.left + from.width / 2) + "px");
  el.style.setProperty("--ty", to.top + to.height / 2 - (from.top + from.height / 2) + "px");
  el.className = "out";
  await sleep(520);
  el.hidden = true;
  const w = $(".goals-wrap");
  w.classList.remove("flash"); void w.offsetWidth; w.classList.add("flash");
}

let scoreAnim = 0;
function updateHud() {
  $("#moves").textContent = Math.max(0, moves);
  $("#moves-badge").classList.toggle("low", moves <= 5 && !ended);
  $("#goals").innerHTML = goalChips(level, true);
  $("#goals").dataset.n = goalList(level, false).length;
  const pct = Math.min(100, (score / (level.target * STAR_STEPS[2])) * 100);
  $("#progress-fill").style.width = pct + "%";
  document.querySelectorAll(".progress i").forEach((el, i) => el.classList.toggle("on", score >= level.target * STAR_STEPS[i]));
  // Le score défile jusqu'à sa nouvelle valeur.
  cancelAnimationFrame(scoreAnim);
  const from = shownScore, to = score, t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / 500);
    shownScore = from + (to - from) * (1 - Math.pow(1 - k, 3));
    $("#score").textContent = fmt(shownScore);
    if (k < 1) scoreAnim = requestAnimationFrame(step);
  };
  scoreAnim = requestAnimationFrame(step);
}

function flyToGoal(color, r, c) {
  const goal = document.querySelector(`#goals [data-goal="${color}"] .mini`);
  if (!goal) return;
  const [x, y] = cellCenter(r, c);
  const g = goal.getBoundingClientRect();
  const f = document.createElement("div");
  f.className = "flyer";
  f.innerHTML = gemHtml(color);
  Object.assign(f.style, { left: x + "px", top: y + "px", width: cell * 0.7 + "px", height: cell * 0.7 + "px" });
  document.body.appendChild(f);
  requestAnimationFrame(() => {
    f.style.transform = `translate(${g.left + g.width / 2 - x}px, ${g.top + g.height / 2 - y}px) scale(.5)`;
    f.style.opacity = "0.2";
  });
  setTimeout(() => f.remove(), 700);
}

/** Une note gelée touchée par un alignement ou une tuile spéciale perd une couche de glace. */
function degeler(t, r, c) {
  t.gel--;
  t.triggered = false;
  renderGel(t);
  flash(t, t.gel ? "crack" : "thaw", 500);
  const [x, y] = cellCenter(r, c);
  FX.burst(x, y, "#d8f3ff", { count: t.gel ? 8 : 14, power: t.gel ? 0.7 : 1.1 });
}

function layout() {
  const b = boardEl();
  cell = b.clientWidth / N;
  b.style.setProperty("--cell", cell + "px");
  if (grid.length) forEachTile((t, r, c) => place(t, r, c, 0));
}
const pct = (i) => (i * 100) / N + "%";

/* ====================================================================== */
/* Déroulé d'un niveau                                                    */
/* ====================================================================== */
function worldOf(index) { return WORLDS[Math.min(WORLDS.length - 1, Math.floor(index / 10))]; }

function levelCard(index) {
  refreshLives();
  if (save.lives <= 0) { showNoLives(index); return; }
  const lv = getLevel(index);
  const st = save.stars[index] || 0;
  modal(`<small class="kit-surtitre">${worldOf(index).name}</small><h2>Niveau ${lv.number}</h2>
    <div class="stars small">${[1, 2, 3].map((n) => `<span class="star ${n <= st ? "on" : ""}">${ICONS.star}</span>`).join("")}</div>
    <div class="goal-box"><small class="kit-surtitre">Objectif</small><div class="gs-goals">${goalSentence(lv)}</div>
      <div class="gs-moves">en <b>${lv.moves}</b> coups</div></div>
    ${save.best[index] ? `<p class="muted">Meilleur score : ${fmt(save.best[index])}</p>` : ""}
    <button class="kit-btn big" data-act="play">${ICONS.play} Jouer</button>
    <button class="kit-btn ghost" data-act="close">Retour</button>`, (act) => { if (act === "play") startLevel(index); });
}

async function startLevel(index, { replayTutorial = false } = {}) {
  refreshLives();
  if (save.lives <= 0) { showNoLives(index); return; }
  level = getLevel(index);
  Stats.debut("level", level.number, { moves: level.moves, colors: level.colors, boosters: 0,
    goal: level.boites ? "boites" : level.cles ? "cles" : level.couacs ? "couacs" : level.reveils ? "reveils"
      : level.ice.length ? "ice" : Object.keys(level.collect).length ? "collect" : "score",
    forme: !!level.holes, tapis: !!level.tapis,
    tutorial: !!(level.tutorial && (!save.tutorialDone || replayTutorial)) });
  score = 0; shownScore = 0; moves = level.moves; collected = {}; ended = false; busy = true; videosCoups = 0; issue = null;
  trous = new Set((level.holes || []).map(([r, c]) => key(r, c)));
  clesSorties = 0; reveilsArretes = 0; reveilsCrees = 0; videosReveil = 0; coupsJoues = 0;
  booster = null;
  btut = null;
  FX.setHue(worldOf(index).hue);
  await showScreen("game");
  const b = boardEl();
  b.innerHTML = "";
  $("#level-title").textContent = "Niveau " + level.number;
  prevGoals = {};
  layout();
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++) {
      const bg = document.createElement("div");
      bg.className = "cellbg" + (trous.has(key(r, c)) ? " trou" : (r + c) % 2 ? " alt" : "");
      bg.style.left = pct(c); bg.style.top = pct(r);
      b.appendChild(bg);
    }
  // Tapis roulants : une bande à flèches sur chaque rangée qui avance.
  for (const [r, sens] of Object.entries(level.tapis || {})) {
    const bande = document.createElement("div");
    bande.className = "tapis" + (sens < 0 ? " gauche" : "");
    bande.style.top = pct(+r);
    b.appendChild(bande);
  }
  const withTutorial = level.tutorial && (!save.tutorialDone || replayTutorial);
  const preset = withTutorial ? tutorialColors() : null;
  // Plateau de départ sans alignement, avec au moins un coup possible.
  do {
    b.querySelectorAll(".tile").forEach((e) => e.remove());
    grid = Array.from({ length: N }, () => Array(N).fill(null));
    reveilsCrees = 0;
    // Pièces posées d'abord (boîtes, clés, fausses notes), puis les notes autour.
    for (const [r, c, n] of level.boites || []) { const t = makeTile(null, null, "boite"); t.n = n; renderTile(t); grid[r][c] = t; }
    for (const [r, c] of level.cles || []) grid[r][c] = makeTile(null, null, "cle");
    for (const [r, c] of level.couacs || []) grid[r][c] = makeTile(null, null, "couac");
    for (let r = 0; r < N; r++)
      for (let c = 0; c < N; c++) {
        if (grid[r][c] || trous.has(key(r, c))) continue;
        let col;
        if (preset) col = preset[r][c];
        else do col = randColor(); while (wouldMatch(colorAt, r, c, col));
        grid[r][c] = makeTile(col);
      }
    forEachTile((t, r, c) => place(t, r - N - 1, c, 0));
    for (const [r, c, l] of level.ice) { grid[r][c].gel = l; renderGel(grid[r][c]); }
    if (level.reveils) for (const [r, c] of level.reveils.depart) {
      const t = grid[r][c];
      if (t && !t.kind && !gelee(t)) { t.reveil = level.reveils.temps; reveilsCrees++; renderTile(t); }
    }
  } while (!findMove());
  // Clés de sol : une marque dorée sous la case de sortie de chaque colonne.
  if (level.cles) for (let c = 0; c < N; c++) {
    const r = caseSortie(c);
    if (r < 0) continue;
    const m = document.createElement("div");
    m.className = "sortie-cle";
    m.style.left = pct(c); m.style.top = pct(r);
    b.appendChild(m);
  }
  updateBoosters();
  updateHud();
  b.getBoundingClientRect();
  // Les notes tombent en cascade, colonne après colonne.
  forEachTile((t, r, c) => {
    t.el.style.transitionDelay = c * 45 + (N - r) * 35 + "ms";
    place(t, r, c, 620);
  });
  await sleep(1150);
  forEachTile((t) => (t.el.style.transitionDelay = ""));
  busy = false;

  if (withTutorial && preset) { runTutorial(); return; }
  busy = true;
  await goalSplash();
  busy = false;
  if (level.intro && !save.intros[level.intro]) {
    await introCard(level.intro);
    save.intros[level.intro] = true; persist();
  }
  if (level.boosterTuto && !save.boosterTutoDone) { runBoosterTutorial(); return; }
  scheduleHint();
}


const INTROS = {
  collect: {
    title: "Récolte",
    art: () => `<div class="demo">${[0, 0, 0].map((c) => gemHtml(c)).join("")}</div>`,
    text: "Fais disparaître le nombre de notes demandé dans chaque couleur. Le compteur en haut diminue à chaque note récoltée.",
  },
  bomb: {
    title: "La bombe",
    art: () => `<div class="demo l-shape"><span>${gemHtml(1)}</span><span>${gemHtml(1)}</span><span>${gemHtml(1)}</span><span>${gemHtml(1)}</span><span>${gemHtml(1)}</span></div><div class="demo arrow">→ ${gemHtml(1, "bomb")}</div>`,
    text: "Aligne 5 notes en forme de <b>L</b> ou de <b>T</b> : tu obtiens une bombe qui efface toutes les notes autour d'elle.",
  },
  ice: {
    title: "Les notes gelées",
    art: () => `<div class="demo"><span class="ice-demo">${gemHtml(3)}</span><span class="ice-demo">${gemHtml(4)}</span></div>`,
    text: "Une note gelée est <b>bloquée</b> : on ne peut pas la déplacer, et elle reste à sa place quand les notes tombent. Aligne-la avec deux notes de sa couleur, ou fais-la toucher par une tuile spéciale, pour la libérer. Libère-les toutes pour gagner !",
  },
  star: {
    title: "L'étoile",
    art: () => `<div class="demo">${[5, 5, 5, 5, 5].map((c) => gemHtml(c)).join("")}</div><div class="demo arrow">→ ${gemHtml(RAINBOW)}</div>`,
    text: "Aligne <b>5 notes</b> en ligne droite pour créer une étoile. Échange-la avec une note : toutes les notes de cette couleur disparaissent !",
  },
  combo: {
    title: "Les combinaisons",
    art: () => `<div class="demo">${gemHtml(0, "h")}<b>+</b>${gemHtml(2, "bomb")}</div>`,
    text: "Échange <b>deux notes spéciales</b> entre elles pour un effet géant. Essaie étoile + étoile pour vider tout le plateau !",
  },
  ice2: {
    title: "Glace épaisse",
    art: () => `<div class="demo"><span class="ice-demo thick">${gemHtml(4)}</span><b>→</b><span class="ice-demo">${gemHtml(4)}</span><b>→</b><span class="mini">${gemHtml(4)}</span></div>`,
    text: "La glace épaisse résiste : le premier alignement la <b>fissure</b>, le deuxième libère la note.",
  },
  boites: {
    title: "Boîtes à musique",
    art: () => `<div class="demo">${pieceHtml("boite")}${pieceHtml("boite", 2)}${pieceHtml("boite", 3)}</div>`,
    text: "Des boîtes en bois bloquent des cases. Fais un alignement <b>juste à côté</b> d'une boîte pour lui retirer une couche. Les plus sombres en ont plusieurs. Ouvre-les toutes !",
  },
  formes: {
    title: "Plateaux en forme",
    art: () => `<div class="demo"><span class="trou-demo"></span>${gemHtml(0)}${gemHtml(0)}<span class="trou-demo"></span></div>`,
    text: "Le plateau n'est plus toujours carré : les <b>cases vides</b> changent les alignements possibles. Les notes passent par-dessus en tombant.",
  },
  cles: {
    title: "Clés de sol",
    art: () => `<div class="demo">${pieceHtml("cle")}<b>↓</b>${gemHtml(2)}</div>`,
    text: "Fais descendre les clés de sol <b>tout en bas</b> du plateau (la ligne dorée) : elles sortent. Casse les notes en dessous d'elles pour leur faire de la place.",
  },
  couacs: {
    title: "Fausses notes",
    art: () => `<div class="demo">${pieceHtml("couac")}${pieceHtml("couac")}<b>←</b>${gemHtml(4)}</div>`,
    text: "Les fausses notes grises gagnent <b>une case à chaque coup</b> où tu n'en effaces aucune. Un alignement juste à côté en fait taire une. Ne les laisse pas s'étendre !",
  },
  reveils: {
    title: "Réveils",
    art: () => `<div class="demo"><span class="reveil-wrap">${gemHtml(0)}<span class="reveil-badge">7</span></span><span class="reveil-wrap">${gemHtml(3)}<span class="reveil-badge urgent">2</span></span></div>`,
    text: "Une note-réveil a un compte à rebours qui baisse à chaque coup. <b>Aligne-la avant 0</b>, sinon le réveil sonne et la partie s'arrête.",
  },
  tapis: {
    title: "Tapis roulants",
    art: () => `<div class="demo"><span class="tapis-demo">${gemHtml(1)}${gemHtml(5)}${gemHtml(3)}</span></div>`,
    text: "Les rangées à flèches <b>avancent d'une case</b> après chaque coup et emportent leurs notes. La note qui sort d'un côté revient de l'autre.",
  },
};
function introCard(id) {
  const it = INTROS[id];
  return new Promise((res) =>
    modal(`<small class="kit-surtitre">Nouveau !</small><h2>${it.title}</h2><div class="intro-art">${it.art()}</div><p>${it.text}</p>
      <button class="kit-btn big" data-act="close">Compris !</button>`, res));
}

async function checkEnd() {
  if (ended || tut || btut) return;
  const won = hasSideGoals() ? goalsDone() : score >= level.target;
  if ((hasSideGoals() && won) || moves <= 0) {
    ended = true;
    clearHint();
    updateHud();
    if (won) { await finale(); onWin(); } else { await sleep(500); Stats.echec({ score }); issue = "plusDeCoups"; onOutOfMoves(); }
  }
}

/** Coups restants → bonus. Retour de testeur : un par un, c'était trop long (jusqu'à 8 secondes).
 *  Maintenant, en une seule vague : chaque coup restant (8 au plus) transforme une note en ligne, puis
 *  toutes les lignes sautent ensemble. Les coups au-delà de 8 valent 300 points chacun, comme avant. */
const POINTS_PAR_COUP_FINAL = 570;   // ce que rapportait une ligne déclenchée seule (7 notes × 60 + la rayée 150)
async function finale() {
  busy = true;
  banner("Bravo !", "big");
  Sound.win();
  await sleep(900);
  const n = Math.min(moves, 8);
  score += Math.max(0, moves - n) * 300;
  if (n > 0) {
    banner("Coups restants en bonus !", "small");
    const cand = [];
    forEachTile((t, r, c) => { if (!t.special && !t.kind && !t.reveil && !gelee(t) && t.color !== RAINBOW) cand.push([t, r, c]); });
    for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cand[i], cand[j]] = [cand[j], cand[i]]; }
    const choix = cand.slice(0, n), cases = new Set();
    for (const [t, r, c] of choix) {
      t.special = Math.random() < 0.5 ? "h" : "v";
      renderTile(t); flash(t, "born", 500);
      cases.add(key(r, c));
    }
    moves = 0; updateHud();
    await sleep(550);
    // toutes les lignes en même temps ; les lignes qui se croisent comptent moins de cases :
    // on complète pour que la finale rapporte au moins autant qu'avant (les étoiles ne changent pas)
    const avant = score;
    combo = 1;
    await clearCells(cases);
    const manque = choix.length * POINTS_PAR_COUP_FINAL - (score - avant);
    if (manque > 0) score += manque;
    await tomber();
  }
  moves = 0;
  // Pas de réaction en chaîne sans fin : la partie est finie, 2 vagues suffisent.
  await cascade(null, 2);
  updateHud();
  busy = false;
}

function onWin() {
  issue = "gagne";
  const i = level.number - 1;
  const stars = Math.max(1, starsFor(score));
  const prevBest = save.best[i] || 0;
  const prevStars = save.stars[i] || 0;
  const isRecord = prevBest > 0 && score > prevBest;
  save.stars[i] = Math.max(save.stars[i] || 0, stars);
  save.best[i] = Math.max(save.best[i] || 0, score);
  save.unlocked = Math.max(save.unlocked, Math.min(LEVEL_COUNT, level.number + 1));
  persist();
  const gains = levelRewards(prevStars, stars);
  Stats.gagne({ stars, score, record: isRecord, first: prevStars === 0, gains: gains.length });
  const gainHtml = gains.length ? `<div class="reward-box"><small class="kit-surtitre">${level.number % 5 === 0 && prevStars === 0 ? "Coffre de palier" : "Bonus gagné"}</small>
    <div class="reward-items">${gains.map((k) => `<span>${ICONS[BOOSTERS[k].icon]}<b>+1</b><small>${BOOSTERS[k].name}</small></span>`).join("")}</div></div>` : "";
  FX.confetti();
  modal(`<small class="kit-surtitre">Niveau ${level.number}</small><h2>Bravo !</h2>
    <div class="stars">${[1, 2, 3].map((n) => `<span class="star" data-n="${n}">${ICONS.star}</span>`).join("")}</div>
    <p class="final-score" id="final-score">0</p>
    ${isRecord ? `<p class="record">Nouveau record !</p>` : ""}
    ${gainHtml}
    <div class="kit-rang">
      <button class="kit-btn ghost" data-act="map">${ICONS.map} Carte</button>
      ${level.number < LEVEL_COUNT ? `<button class="kit-btn big" data-act="next">Suivant ${ICONS.play}</button>` : ""}
    </div>`, async (act) => {
    const fini = level;
    await Ads.maybeInterstitial(level.number);
    // pendant la pub, le joueur a pu repartir par la sortie de secours : on ne rouvre rien par-dessus
    if (level !== fini || issue !== "gagne") return;
    if (level.number >= 2 && save.notif === null && Notify.supported) await askNotifications();
    if (act === "next") levelCard(level.number); else openMap();
  }, {
    // « Suivant » après une belle victoire : la fenêtre de notation du store passe par-dessus, puis le jeu continue
    avantFermer: (act) => {
      if (act !== "next" || (save.notif === null && Notify.supported)) return null; // les rappels vont être proposés
      return Avis.doitDemander({ niveau: level.number, etoiles: stars, premiere: prevStars === 0 }) ? Avis.demander(level.number) : null;
    },
  });
  // Les étoiles s'allument une à une, puis le score défile.
  document.querySelectorAll("#kit-fenetre-boite .star").forEach((el, k) => {
    if (k < stars) setTimeout(() => {
      el.classList.add("on");
      Sound.star();
      const r = el.getBoundingClientRect();
      FX.sparkle(r.left + r.width / 2, r.top + r.height / 2, 18);
    }, 500 + k * 450);
  });
  const fs = $("#final-score"), t0 = performance.now();
  const tick = (t) => {
    const k = Math.min(1, (t - t0) / 1400);
    if (fs) fs.textContent = fmt(score * (1 - Math.pow(1 - k, 3))) + " pts";
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/**
 * Partie perdue tout près du but : phrase qui dit ce qui manque (« Plus que 4 notes ! »), sinon null.
 * Demande de Sébastien (31/12) : inciter au maximum à continuer quand il manque peu.
 */
function presqueFini() {
  const goals = goalList(level, true);
  if (!hasSideGoals()) {
    const g = goals.find((x) => x.score);
    return g && g.left > 0 && g.left <= g.total * 0.3 ? `Plus que ${fmt(g.left)} points !` : null;
  }
  const objectifs = goals.filter((g) => !g.score);
  const restants = objectifs.filter((g) => g.left > 0);
  const n = restants.reduce((a, g) => a + g.left, 0);
  const total = objectifs.reduce((a, g) => a + g.total, 0);
  if (!n || n > Math.max(3, total * 0.25)) return null;
  const sortes = new Set(restants.map((g) => g.what));
  if (n === 1) return `Il n'en manque qu'${restants[0].m ? "un" : "une"} !`;
  return sortes.size === 1 ? `Plus que ${n} ${restants[0].what} !` : `Plus que ${n} à faire !`;
}

function onOutOfMoves() {
  Sound.lose();
  const presque = presqueFini();
  const titre = presque ? "Si près du but !" : hasSideGoals() ? "Plus de coups !" : "Il manque des points…";
  const lot = Store.product("melopop_coups");
  modal(`<h2>${titre}</h2>${presque ? `<p class="presque">${presque}</p>` : ""}
    <div class="goals-card">${goalChips(level, true)}</div>
    ${save.boosters.moves > 0 ? `<button class="kit-btn big" data-act="usemoves">${ICONS.clock} Utiliser un bonus +3 coups (${save.boosters.moves})</button>` : ""}
    <p>${videosCoups ? "Encore une courte vidéo pour" : "Regarde une courte vidéo pour obtenir"} <b>5 coups de plus</b>.</p>
    <button class="kit-btn big reward" data-act="reward">${ICONS.video} +5 coups</button>
    ${save.boosters.moves <= 0 && lot ? `<button class="kit-btn" data-act="buymoves">${ICONS.clock} ${lot.titre} : ${Store.priceOf(lot)}</button>` : ""}
    <button class="kit-btn ghost" data-act="giveup">Abandonner (−1 vie)</button>`, async (act) => {
    if (act === "usemoves") {
      save.boosters.moves--; persist(); updateBoosters();
      moves += 3; ended = false; issue = null; updateHud(); scheduleHint();
      banner("+3 coups !");
      return;
    }
    if (act === "buymoves") {
      // achat (ou annulation) : retour à la même fenêtre, avec le bouton « Utiliser un bonus +3 coups »
      await Boutique.acheter(lot);
      onOutOfMoves();
      return;
    }
    if (act === "reward") {
      const ok = await Ads.rewarded("coups");
      if (ok) {
        videosCoups++;
        moves += 5; ended = false; issue = null; updateHud(); scheduleHint();
        banner("+5 coups !");
        return;
      }
      onOutOfMoves();
      return;
    }
    Stats.quitter("giveup");
    loseLife();
    issue = "perdu";
    onLose();
  });
}

const refreshLives = () => (MODE_TEST ? (save.lives = 5) : vies.rafraichir());
const loseLife = () => (MODE_TEST ? null : vies.perdre());
const nextLifeIn = () => vies.prochaineDans();

function onLose() {
  const fini = level;
  // Plus de vie : la vidéo et la recharge sont proposées tout de suite (avant, il fallait toucher « Réessayer »).
  const aZero = save.lives <= 0 && !MODE_TEST;
  const lot = Store.product("melopop_lives");
  modal(`<h2>Niveau échoué</h2>
    <div class="lives-big">${ICONS.heart}<b>${save.lives}</b></div>
    <p>${save.lives ? "Il te reste " + save.lives + (save.lives > 1 ? " vies." : " vie.") : "Tu n'as plus de vie pour l'instant."}</p>
    ${aZero ? `<p class="muted">Prochaine vie dans <b id="life-timer">${nextLifeIn()}</b></p>
    <button class="kit-btn big reward" data-act="reward">${ICONS.video} Vidéo : +1 vie et rejouer</button>
    ${lot ? `<button class="kit-btn" data-act="buy">${ICONS.heart} Toutes mes vies : ${Store.priceOf(lot)}</button>` : ""}
    <button class="kit-btn ghost" data-act="map">${ICONS.map} Carte</button>`
    : `<div class="kit-rang"><button class="kit-btn ghost" data-act="map">${ICONS.map} Carte</button>
    <button class="kit-btn big" data-act="retry">Réessayer</button></div>`}`, async (act) => {
    if (act === "reward") {
      if (await Ads.rewarded("vie")) {
        vies.gagner(1); updateLivesUi(); Sound.gift();
        if (level === fini && issue === "perdu") startLevel(level.number - 1);
      } else if (level === fini && issue === "perdu") onLose();
      return;
    }
    if (act === "buy") {
      const ok = await Boutique.acheter(lot);
      if (level !== fini || issue !== "perdu") return;
      if (ok) startLevel(level.number - 1); else onLose();
      return;
    }
    await Ads.maybeInterstitial(level.number);
    if (level !== fini || issue !== "perdu") return; // déjà reparti par la sortie de secours
    if (act === "retry") startLevel(level.number - 1); else openMap();
  });
}

function showNoLives(index) {
  modal(`<div class="lives-big">${ICONS.heart}<b>${save.lives}</b></div><h2>${save.lives ? "Vies" : "Plus de vies"}</h2>
    <p>${vies.pleines ? "Tes vies sont au maximum." : `Prochaine vie dans <b id="life-timer">${nextLifeIn()}</b>`}</p>
    ${!vies.pleines ? `<button class="kit-btn big reward" data-act="reward">${ICONS.video} Regarder une vidéo : +1 vie</button>
      <button class="kit-btn" data-act="buy">${ICONS.heart} Toutes mes vies : ${Store.priceOf(Store.product("melopop_lives"))}</button>` : ""}
    <button class="kit-btn ghost" data-act="close">${save.lives ? "Fermer" : "Plus tard"}</button>`, async (act) => {
    if (act === "buy") {
      const ok = await Boutique.acheter(Store.product("melopop_lives"));
      if (ok && index !== undefined) startLevel(index);
      return;
    }
    if (act === "reward" && (await Ads.rewarded("vie"))) {
      vies.gagner(1);
      updateLivesUi();
      Sound.gift();
      if (index !== undefined) startLevel(index);
    }
  });
}

/* ====================================================================== */
/* Fenêtres, écrans                                                       */
/* ====================================================================== */
// Écrans : la bannière n'est permise que sur la carte (règle commune : jamais pendant le jeu).
Ecrans.configurer({ initial: "loading", banniere: ["map"] });
const showScreen = (id, beforeShow) => Ecrans.afficher(id, beforeShow);

function updateLivesUi() {
  refreshLives();
  document.querySelectorAll(".lives").forEach((e) => (e.textContent = save.lives));
  document.querySelectorAll(".lives-timer").forEach((e) => (e.textContent = vies.pleines ? "max" : nextLifeIn()));
  const lt = $("#life-timer");
  if (lt) lt.textContent = nextLifeIn();
  const total = Object.values(save.stars).reduce((a, b) => a + b, 0);
  document.querySelectorAll(".total-stars").forEach((e) => (e.textContent = total));
  const giftBtn = $("#gift-btn");
  if (giftBtn) giftBtn.classList.toggle("ready", cadeau.pret);
}

/* ---------------------------------------------------------------------- */
/* Carte des niveaux                                                      */
/* ---------------------------------------------------------------------- */
const STEP_Y = 104, BANNER_H = 120, PAD_Y = 90;

function openMap() {
  showScreen("map", renderMap);
}
// 500 niveaux : la carte garde toute sa hauteur, mais ne dessine que les mondes proches de l'écran
// (le monde visible et un de chaque côté), redessinés quand on change de monde en faisant défiler.
const WORLD_H = 10 * STEP_Y + BANNER_H;
let carte = null; // { width, total, de, a }
function renderMap() {
  const wrap = $("#level-list");
  const width = Math.min(wrap.clientWidth || innerWidth, 520);
  const total = PAD_Y * 2 + WORLDS.length * WORLD_H;
  carte = { width, total, de: -1, a: -1 };
  wrap.innerHTML = `<div class="map-inner" style="height:${total}px;width:${width}px"></div>`;
  wrap.onclick = (e) => {
    const n = e.target.closest(".node:not(.locked)");
    if (n) { Sound.tap(); levelCard(+n.dataset.level); }
  };
  const cur = Math.min(LEVEL_COUNT - 1, Math.max(0, save.unlocked - 1));
  wrap.scrollTop = mapY(cur) - wrap.clientHeight / 2;
  onMapScroll();
  updateLivesUi();
}
const mapY = (i) => carte.total - (PAD_Y + Math.floor(i / 10) * WORLD_H + BANNER_H + (i % 10) * STEP_Y + 40);
const mapX = (i) => carte.width / 2 + Math.sin(i * 0.85) * carte.width * 0.3;
function dessinerMondes(de, a) {
  const inner = $("#level-list .map-inner");
  if (!inner) return;
  carte.de = de; carte.a = a;
  const { width, total } = carte;
  const premier = Math.max(0, de * 10), dernier = Math.min(LEVEL_COUNT - 1, a * 10 + 9);
  // Chemin pointillé reliant les niveaux (avec le bout qui mène aux mondes voisins).
  let d = "";
  for (let i = Math.max(0, premier - 1); i <= Math.min(LEVEL_COUNT - 1, dernier + 1); i++) {
    const x = mapX(i), y = mapY(i);
    if (!d) d += `M${x},${y}`;
    else {
      const px = mapX(i - 1), py = mapY(i - 1);
      d += ` C${px},${(py + y) / 2} ${x},${(py + y) / 2} ${x},${y}`;
    }
  }
  let html = `<svg class="path" width="${width}" height="${total}"><path d="${d}" class="road"/><path d="${d}" class="road-dash"/></svg>`;
  for (let wi = de; wi <= a; wi++) {
    const w = WORLDS[wi];
    const top = total - (PAD_Y + wi * WORLD_H + BANNER_H);
    html += `<div class="world-banner" style="top:${top}px;--h:${w.hue}"><small>Monde ${wi + 1}</small><b>${w.name}</b></div>`;
    html += `<div class="world-deco" style="top:${top - WORLD_H / 2}px;--h:${w.hue}">${GLYPHS[wi % GLYPHS.length]}</div>`;
  }
  for (let i = premier; i <= dernier; i++) {
    const locked = i + 1 > save.unlocked, st = save.stars[i] || 0, current = i + 1 === save.unlocked;
    const cls = locked ? "locked" : st ? "done" : "open";
    html += `<button class="node ${cls}${current ? " current" : ""}" data-level="${i}" style="left:${mapX(i)}px;top:${mapY(i)}px;--h:${worldOf(i).hue}" ${locked ? "disabled" : ""}>
      ${current ? `<span class="marker">${GLYPHS[1]}</span>` : ""}
      <b>${locked ? ICONS.lock : i + 1}</b>
      <span class="nstars">${[1, 2, 3].map((n) => `<i class="${n <= st ? "on" : ""}">${ICONS.star}</i>`).join("")}</span></button>`;
  }
  inner.innerHTML = html;
}
function onMapScroll() {
  const wrap = $("#level-list");
  if (!carte || !wrap.querySelector(".map-inner")) return;
  const fromBottom = carte.total - (wrap.scrollTop + wrap.clientHeight / 2) - PAD_Y;
  const wi = Math.max(0, Math.min(WORLDS.length - 1, Math.floor(fromBottom / WORLD_H)));
  FX.setHue(WORLDS[wi].hue);
  const de = Math.max(0, wi - 1), a = Math.min(WORLDS.length - 1, wi + 1);
  if (de !== carte.de || a !== carte.a) dessinerMondes(de, a);
}

/* ---------------------------------------------------------------------- */
/* Accueil, cadeau du jour, réglages, aide                                */
/* ---------------------------------------------------------------------- */
function openHome() {
  FX.setHue(WORLDS[0].hue);
  showScreen("home");
  $("#play-label").textContent = save.unlocked > 1 ? `Niveau ${save.unlocked}` : "Commencer";
  updateLivesUi();
}

function openGift() {
  Sound.tap();
  if (!cadeau.pret) {
    modal(`<div class="kit-fenetre-icone">${ICONS.gift}</div><h2>Cadeau du jour</h2><p>Tu as déjà ouvert le cadeau d'aujourd'hui. Reviens demain !</p>
      <button class="kit-btn big" data-act="close">OK</button>`);
    return;
  }
  modal(`<small class="kit-surtitre">Cadeau du jour</small><h2>Une surprise t'attend</h2>
    <button class="chest" data-act="open" aria-label="Ouvrir le cadeau">${ICONS.gift}</button>
    <p class="muted">Touche le cadeau pour l'ouvrir</p>`, (act) => {
    if (act !== "open") return;
    const g = cadeau.ouvrir();
    Stats.track("gift_open", { kind: g.kind });
    if (g.kind === "life") vies.gagner(1, { depasser: true });
    else if (g.kind === "hammer2") inventaire.ajouter("hammer", 2);
    else inventaire.ajouter(g.kind);
    updateLivesUi();
    Sound.gift();
    modal(`<small class="kit-surtitre">Cadeau du jour</small><div class="gift-reward">${ICONS[g.icon]}</div><h2>${g.label} !</h2>
      <p class="muted">Un nouveau cadeau t'attend demain.</p><button class="kit-btn big" data-act="close">Super !</button>`);
    const r = $(".gift-reward").getBoundingClientRect();
    FX.sparkle(r.left + r.width / 2, r.top + r.height / 2, 24);
  });
}

function openSettings(fromGame = false) {
  ouvrirReglages({
    data: save, enregistrer: persist, enJeu: fromGame,
    actions: {
      tutoriel: () => startLevel(0, { replayTutorial: true }),
      aide: () => openHelp(fromGame ? "game" : Ecrans.actuel),
      effacer: () => { sauvegarde.reinitialiser(); openHome(); },
      fermer: () => { if (fromGame) resumeGame(); },
    },
  });
}

let helpReturn = "home";
function openHelp(ret = "home") {
  helpReturn = ret;
  showScreen("help");
}
function closeHelp() {
  if (helpReturn === "game") { showScreen("game"); resumeGame(); }
  else if (helpReturn === "map") openMap();
  else openHome();
}

function pause() {
  if (busy || tut) return;
  if (ended) { if (issue) sortieDeSecours(); return; }
  Sound.tap();
  modal(`<h2>Pause</h2>
    <button class="kit-btn big" data-act="close">${ICONS.play} Reprendre</button>
    <button class="kit-btn" data-act="settings">Réglages</button>
    <button class="kit-btn" data-act="help">Comment jouer</button>
    <button class="kit-btn ghost danger" data-act="quit">Quitter le niveau (−1 vie)</button>`, (act) => {
    if (act === "settings") openSettings(true);
    if (act === "help") openHelp("game");
    if (act === "quit") { ended = true; clearHint(); Stats.quitter("pause"); loseLife(); openMap(); }
  });
}
function resumeGame() { scheduleHint(); }

/**
 * Niveau terminé mais plus aucune fenêtre à l'écran : le bouton pause permet d'en sortir.
 * Retour testeur : après la victoire du niveau 17 et une pub, l'écran restait figé sur le plateau,
 * sans fenêtre, et il fallait fermer l'appli (le bouton pause ne faisait plus rien une fois le niveau fini).
 */
function sortieDeSecours() {
  Sound.tap();
  Stats.track("end_rescue", { level: level.number, issue });
  if (issue === "plusDeCoups") { onOutOfMoves(); return; }
  if (issue === "perdu") { onLose(); return; }
  const st = save.stars[level.number - 1] || 0;
  modal(`<small class="kit-surtitre">Niveau ${level.number}</small><h2>Niveau réussi !</h2>
    <div class="stars small">${[1, 2, 3].map((n) => `<span class="star ${n <= st ? "on" : ""}">${ICONS.star}</span>`).join("")}</div>
    ${level.number < LEVEL_COUNT ? `<button class="kit-btn big" data-act="next">Niveau suivant ${ICONS.play}</button>` : ""}
    <button class="kit-btn ghost" data-act="map">${ICONS.map} Carte</button>`, (act) => {
    if (act === "next") levelCard(level.number); else openMap();
  });
}

/* ---------------------------------------------------------------------- */
/* Boutique                                                               */
/* ---------------------------------------------------------------------- */
const SHOP_ART = {
  noads: () => `<div class="shop-art noads">${ICONS.noads}</div>`,
  starter: () => `<div class="shop-art">${ICONS.gift}</div>`,
  small: () => `<div class="shop-art pair">${ICONS.hammer}${ICONS.bomb}</div>`,
  big: () => `<div class="shop-art chest-art">${ICONS.chest}</div>`,
  lives: () => `<div class="shop-art heart">${ICONS.heart}</div>`,
  moves: () => `<div class="shop-art">${ICONS.clock}</div>`,
};
Boutique.configurer({
  data: save, enregistrer: persist,
  art: (p) => (SHOP_ART[p.art] || SHOP_ART.starter)(),
  // Contenu d'un lot (jeu.json › produits › contenu) : bonus et vies.
  accorder: (p) => {
    const g = p.contenu || {};
    inventaire.ajouterContenu(g);
    if (g.lives === "full") vies.remplir();
  },
  apres: () => { updateLivesUi(); if (Ecrans.actuel === "game") updateBoosters(); },
  effet: () => FX.confetti(),
  inventaire: () => BOOSTER_KEYS.map((k) => `<span title="${BOOSTERS[k].name}">${ICONS[BOOSTERS[k].icon]}<b>${save.boosters[k] || 0}</b></span>`).join("")
    + `<span class="inv-heart">${ICONS.heart}<b>${save.lives}</b></span>`,
});

let shopReturn = "home";
function openShop(ret = Ecrans.actuel) {
  Stats.track("shop_open", { from: ret });
  shopReturn = ret;
  showScreen("shop", renderShop);
}
function closeShop() {
  if (shopReturn === "game") { showScreen("game"); resumeGame(); }
  else if (shopReturn === "map") openMap();
  else openHome();
}
const renderShop = () => Boutique.afficher($("#shop-list"), $("#shop-inv"));

/* ---------------------------------------------------------------------- */
/* Notifications                                                          */
/* ---------------------------------------------------------------------- */
const askNotifications = () => proposerRappels(save, persist).then((on) => { Stats.track("reminder_set", { on }); return on; });
function scheduleNotifications() {
  refreshLives();
  Notify.schedule(rappelsStandard({ livesFullAt: vies.pleinesA(), giftOpenedToday: !cadeau.pret }, {
    vies: { titre: "Tes vies sont rechargées ❤️", texte: "Les notes t'attendent : reviens jouer à Mélo Pop !" },
    retour: { titre: "Une nouvelle mélodie t'attend 🎵", texte: "Reviens terminer ton prochain niveau !" },
  }), { enabled: save.notif === true });
}

/* ====================================================================== */
/* Démarrage                                                              */
/* ====================================================================== */
function renderHelp() {
  const rows = [
    [`<div class="demo">${gemHtml(0)}${gemHtml(0)}<span class="swap-demo">${gemHtml(0)}</span></div>`,
      "Échanger", "Fais glisser une note vers une voisine (ou touche-les l'une après l'autre) pour aligner au moins 3 notes identiques."],
    [`<div class="demo">${gemHtml(3, "h")}${gemHtml(4, "v")}</div>`,
      "Note rayée", "Aligne 4 notes. Déclenchée, elle efface toute une rangée ou une colonne, selon le sens de ses rayures."],
    [`<div class="demo">${gemHtml(1, "bomb")}</div>`, "Bombe", "Aligne 5 notes en L ou en T. Elle efface les 8 notes qui l'entourent."],
    [`<div class="demo">${gemHtml(RAINBOW)}</div>`, "Étoile", "Aligne 5 notes en ligne. Échange-la avec une note pour effacer toutes celles de la même couleur."],
    [`<div class="demo">${gemHtml(0, "h")}<b>+</b>${gemHtml(RAINBOW)}</div>`, "Combinaisons", "Échange deux notes spéciales entre elles pour un effet encore plus puissant."],
    [`<div class="demo"><span class="ice-demo">${gemHtml(4)}</span><span class="ice-demo thick">${gemHtml(2)}</span></div>`,
      "Notes gelées", "Une note gelée ne se déplace pas et ne tombe pas. Aligne-la avec deux notes de sa couleur, ou touche-la avec une tuile spéciale, pour la libérer. La glace épaisse demande deux fois."],
    ...["boites", "cles", "couacs", "reveils", "tapis", "formes"].map((id) => [INTROS[id].art(), INTROS[id].title, INTROS[id].text]),
    [`<div class="demo"><span class="mini">${gemHtml(2)}</span><b>12</b></div>`, "Objectifs", "Chaque niveau a un objectif : un score, des notes à récolter ou des notes gelées à libérer, avec un nombre de coups limité."],
    [`<div class="demo icon-demo">${ICONS.star}${ICONS.star}${ICONS.star}</div>`, "Étoiles", "Plus ton score est élevé, plus tu gagnes d'étoiles (jusqu'à 3). Les coups restants rapportent des points bonus."],
    [`<div class="demo icon-demo heart">${ICONS.heart}</div>`, "Vies", "Un niveau perdu coûte une vie. Elles se rechargent toutes seules : une vie toutes les 20 minutes, jusqu'à 5."],
    [`<div class="demo icon-demo small-icons">${ICONS.hammer}${ICONS.bomb}${ICONS.wand}</div>`, "Bonus", "Marteau : casse une note. Bombe : pose une bombe où tu veux. Étoile : efface toute une couleur. Mélange : redistribue le plateau. +3 coups : prolonge le niveau. Aucun bonus ne coûte de coup."],
    [`<div class="demo icon-demo">${ICONS.gift}${ICONS.cart}</div>`, "Gagner des bonus", "Ouvre le cadeau du jour, finis des niveaux avec 3 étoiles, et gagne un coffre tous les 5 niveaux. Des lots de bonus sont aussi en vente dans la boutique."],
  ];
  $("#help-list").innerHTML = rows.map(([art, t, p]) => `<article class="help-card"><div class="help-art">${art}</div><div><h3>${t}</h3><p>${p}</p></div></article>`).join("");
}

function fillIcons() {
  document.querySelectorAll("[data-icon]").forEach((el) => (el.innerHTML = ICONS[el.dataset.icon] + el.innerHTML));
}

async function boot() {
  // Statistiques anonymes (PostHog, clé dans jeu.json) : identifiant aléatoire, désactivables dans les réglages.
  Stats.init({ data: save, enregistrer: persist, build: JEU.version });
  Stats.track("session_start", { unlocked: save.unlocked, stars: Object.values(save.stars).reduce((a, b) => a + b, 0),
    lives: save.lives, noAds: save.noAds, returning: save.unlocked > 1 || save.tutorialDone });
  $("#home-version").textContent = "Version " + JEU.version;
  Avis.noterJour();
  appliquerReglages(save);
  refreshLives();
  fillIcons();
  renderHelp();
  FX.init();
  bindInput();
  const firstTouch = () => { Sound.unlock(); };
  addEventListener("pointerdown", firstTouch, { once: true });

  $("#play").onclick = () => {
    Sound.unlock(); Sound.tap();
    if (!save.tutorialDone) startLevel(0); else openMap();
  };
  $("#home-help").onclick = () => { Sound.tap(); openHelp("home"); };
  $("#home-settings").onclick = () => { Sound.tap(); openSettings(); };
  $("#home-shop").onclick = () => { Sound.tap(); openShop("home"); };
  $("#map-shop").onclick = () => { Sound.tap(); openShop("map"); };
  $("#shop-back").onclick = () => { Sound.tap(); closeShop(); };
  $("#gift-btn").onclick = openGift;
  $("#map-settings").onclick = () => { Sound.tap(); openSettings(); };
  $("#map-back").onclick = () => { Sound.tap(); openHome(); };
  if (MODE_TEST) {
    const h = $("#map-hasard");
    h.hidden = false;
    h.onclick = () => { Sound.tap(); levelCard(60 + Math.floor(Math.random() * (LEVEL_COUNT - 60))); };
    $("#home-version").textContent += " · mode test : tous les niveaux";
  }
  $("#help-back").onclick = () => { Sound.tap(); closeHelp(); };
  $("#pause").onclick = pause;
  document.querySelectorAll(".lives-btn").forEach((b) => (b.onclick = () => { Sound.tap(); refreshLives(); showNoLives(); }));
  document.querySelectorAll("[data-booster]").forEach((b) => (b.onclick = () => onBooster(b.dataset.booster)));
  $("#level-list").addEventListener("scroll", onMapScroll, { passive: true });
  addEventListener("resize", layout);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { Sound.suspend(); scheduleNotifications(); }
    else { if (!demoOuverte) Sound.resume(); Notify.cancelAll(); }
  });
  // démo jouable d'un autre jeu (autopromotion du kit) : elle a ses propres sons, le nôtre se tait
  let demoOuverte = false;
  Ads.surDemo = (ouverte) => { demoOuverte = ouverte; if (ouverte) Sound.suspend(); else Sound.resume(); };
  setInterval(updateLivesUi, 1000);

  // Écran de chargement : on attend les polices, avec une durée minimale pour l'animation.
  const t0 = performance.now();
  try { await Promise.race([document.fonts.ready, sleep(2500)]); } catch (e) { /* ok */ }
  Ads.init();
  Store.init(Boutique.surSansPub);
  await sleep(Math.max(0, 1600 - (performance.now() - t0)));
  openHome();
}
boot();

// Accès de débogage depuis la console.
/** Robot de test (et de réglage des niveaux, outils/calibrer.mjs) : joue le coup qui sert le plus
 *  l'objectif (notes gelées, boîtes, clés, fausses notes, réveils, couleurs à récolter), puis le plus long alignement. */
function valeurCoup(a, b) {
  const ta = grid[a[0]][a[1]], tb = grid[b[0]][b[1]];
  if (ta.color === RAINBOW || tb.color === RAINBOW || (ta.special && tb.special)) return 30;
  swapInGrid(a, b);
  const runs = findRuns();
  let v = 0;
  if (runs.length) {
    const vus = new Set();
    for (const run of runs) {
      v += run.cells.length + (run.cells.length >= 4 ? 6 : 0);
      for (const [rr, cc] of run.cells) {
        const t = grid[rr][cc];
        if (gelee(t)) v += 10;
        if (t.reveil) v += 25 + Math.max(0, 8 - t.reveil) * 6;
        if (level.collect[t.color] !== undefined && (collected[t.color] || 0) < level.collect[t.color]) v += 2;
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const u = inside(rr + dr, cc + dc) && grid[rr + dr][cc + dc];
          if (bloqueur(u) && !vus.has(u.id)) { vus.add(u.id); v += 8; }
        }
        // une note effacée sous une clé de sol la fait descendre
        for (let y = rr - 1; y >= 0; y--) if (grid[y][cc] && grid[y][cc].kind === "cle") { v += 12; break; }
      }
    }
    // une clé échangée vers le bas
    if ((ta.kind === "cle" && b[0] > a[0]) || (tb.kind === "cle" && a[0] > b[0])) v += 15;
  }
  swapInGrid(a, b);
  return runs.length ? v : -1;
}
async function coupRobot() {
  let best = null, bestScore = -1;
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++)
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const a = [r, c], b = [r + dr, c + dc];
        if (!inside(b[0], b[1])) continue;
        if (!echangeable(grid[r][c]) || !echangeable(grid[b[0]][b[1]])) continue;
        let v = valeurCoup(a, b);
        if (v < 0) continue;
        v += Math.random();
        if (v > bestScore) { bestScore = v; best = [a, b]; }
      }
  if (best) await trySwap(best[0], best[1]);
  return !!best;
}

window.__melopop = { get state() { return { level, score, moves, collected, grid, busy, ended, gelees: notesGelees(), coupsJoues,
  objectifs: level && goalList(level, true).map((g) => ({ id: g.id, reste: g.left })) }; },
  startLevel, save, levelCard, Stats, coupRobot, rapide: (v) => (vitesse = v), get issue() { return issue; },
  /** Tests : niveau terminé dont la fenêtre de fin a disparu (écran figé après une pub). */
  /** Réglage des niveaux : donne n coups au niveau en cours. */
  donnerCoups: (n) => { moves = n; updateHud(); },
  finirSansFenetre: (i) => { ended = true; issue = i; clearHint(); },
  finaleAvec: (n) => { moves = n; ended = true; return finale(); } };
