// Générateur de niveaux : construit un niveau au hasard (graine fixe), puis le garde seulement s'il est bon :
// solvable, aucune pièce inutile, pas gagné sans rien poser, bascule et bouton nécessaires. Mesure sa difficulté.
const B = require("../moteur.js");

/** Hasard reproductible (mulberry32). */
function hasard(graine) {
  let a = graine >>> 0;
  const r = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.entier = (min, max) => min + Math.floor(r() * (max - min + 1));
  r.choix = (t) => t[Math.floor(r() * t.length)];
  r.melange = (t) => { for (let i = t.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [t[i], t[j]] = [t[j], t[i]]; } return t; };
  return r;
}

/**
 * spec : { l, h, billes (1 ou 2), pieces (nombre à poser), bascules (0..), blocs [min,max], visses [min,max], bouton (bool) }
 * → niveau vérifié avec sa mesure, ou null si le tirage ne donne rien de bon.
 */
function essayer(spec, r) {
  const { l, h } = spec, fixes = {};
  const libres = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) libres.push([x, y]);
  r.melange(libres);
  const prendre = (filtre = () => true) => { const i = libres.findIndex(filtre); return i < 0 ? null : libres.splice(i, 1)[0]; };
  const nb = (t) => (t ? r.entier(t[0], t[1]) : 0);
  for (let i = nb(spec.blocs); i > 0; i--) { const c = prendre(([, y]) => y > 0); if (c) fixes[B.cle(...c)] = "#"; }
  for (let i = nb(spec.visses); i > 0; i--) { const c = prendre(([, y]) => y > 0 && y < h - 1); if (c) fixes[B.cle(...c)] = r() < .5 ? "D" : "G"; }
  if (spec.ajouter && spec.ajouter(fixes, r, prendre) === false) return null;   // éléments propres à la spec
  { const { corps } = B.tuyaux({ fixes }); for (let i = libres.length - 1; i >= 0; i--) if (corps.has(B.cle(...libres[i]))) libres.splice(i, 1); }
  if (spec.bouton) {
    const o = prendre(([, y]) => y > 0 && y < h - 1), t = prendre(([, y]) => y > 1);
    if (!o || !t) return null;
    fixes[B.cle(...o)] = "O"; fixes[B.cle(...t)] = "T";
  }
  const couleurs = B.COULEURS.slice(0, spec.billes);
  const departs = r.melange([...Array(l).keys()]).slice(0, couleurs.length);
  const pieces = [];
  for (let i = 0; i < spec.pieces; i++) {
    const c = prendre(([x, y]) => y < h - 1 || true);
    if (!c) return null;
    const type = spec.types ? spec.types[i] : i < (spec.bascules || 0) ? "bascule" : "rampe";
    pieces.push({ x: c[0], y: c[1], type, d: r() < .5 ? 1 : -1 });
  }
  const niveau = { l, h, fixes };
  couleurs.forEach((c, i) => (niveau[c] = { depart: departs[i], arrivee: -1 }));
  const essai = B.simuler(niveau, pieces);
  const fin = essai.etapes[essai.etapes.length - 1].billes;
  if (fin.some((b) => !b.fini)) return null;
  const arrivees = fin.map((b) => b.x);
  if (new Set(arrivees).size !== arrivees.length) return null;           // un trou par bille
  couleurs.forEach((c, i) => (niveau[c].arrivee = arrivees[i]));
  const stock = {};
  for (const p of pieces) stock[p.type] = (stock[p.type] || 0) + 1;
  niveau.stock = stock;
  const vide = B.simuler(niveau, []);
  if (vide.gagne) return null;
  // chaque bille doit avoir besoin d'aide : sans pièce, aucune ne tombe seule dans son trou
  if (Object.values(vide.raisons).some((x) => x === "ok") && spec.billes > 1 && spec.exigeant !== false) return null;
  const rech = B.resoudreVite(niveau, stock, spec.limite || 4e5);
  if (rech.coupe || !rech.solutions.length) return null;
  if (rech.solutions.some((s) => s.length < spec.pieces)) return null;     // une pièce serait inutile
  if (stock.bascule && B.resoudreVite(niveau, { ...stock, bascule: 0, rampe: (stock.rampe || 0) + stock.bascule }, 2e5).solutions.length) return null;
  if (stock.tremplin && B.resoudreVite(niveau, { ...stock, tremplin: 0, rampe: (stock.rampe || 0) + stock.tremplin }, 2e5).solutions.length) return null;
  if (spec.utile && !spec.utile(niveau, rech, pieces)) return null;
  const bouton = Object.keys(fixes).find((k) => fixes[k] === "O");
  if (bouton) {
    const sans = { ...fixes }; delete sans[bouton];
    if (B.resoudreVite({ ...niveau, fixes: sans }, stock, 2e5).solutions.length) return null;
  }
  // chaque bille doit toucher au moins une pièce dans chaque solution (sinon l'une d'elles ne sert à rien de neuf)
  niveau.solution = pieces;
  niveau.mesure = mesurer(niveau, rech);
  return niveau;
}

/** Difficulté : pièces à poser, peu de solutions, grand nombre d'essais possibles, éléments spéciaux. */
function mesurer(n, rech) {
  const k = Object.values(n.stock).reduce((a, b) => a + b, 0), s = rech.solutions.length;
  const billes = B.COULEURS.filter((c) => n[c]).length;
  const special = Object.values(n.fixes).filter((v) => v === "O" || v === "D" || v === "G").length;
  return +(k * 1.2 + (s === 1 ? 1.5 : s === 2 ? 1 : s <= 4 ? .5 : 0) + Math.log10(rech.noeuds) * .9
    + (n.stock.bascule ? .8 : 0) + special * .3 + (billes - 1) * .6).toFixed(2);
}

/** Cherche un niveau conforme à la spec (et au filtre), en au plus `essais` tirages. */
function trouver(spec, r, filtre = () => true, essais = 4000) {
  for (let i = 0; i < essais; i++) { const n = essayer(spec, r); if (n && filtre(n)) return n; }
  return null;
}

module.exports = { hasard, essayer, trouver, mesurer };
