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
const rejets = {};
const rejet = (k) => { rejets[k] = (rejets[k] || 0) + 1; return null; };
function essayer(spec, r) {
  const { l, h } = spec, fixes = {};
  const libres = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) libres.push([x, y]);
  r.melange(libres);
  const prendre = (filtre = () => true) => { const i = libres.findIndex(filtre); return i < 0 ? null : libres.splice(i, 1)[0]; };
  const nb = (t) => (t ? r.entier(t[0], t[1]) : 0);
  for (let i = nb(spec.blocs); i > 0; i--) { const c = prendre(([, y]) => y > 0); if (c) fixes[B.cle(...c)] = "#"; }
  for (let i = nb(spec.visses); i > 0; i--) { const c = prendre(([, y]) => y > 0 && y < h - 1); if (c) fixes[B.cle(...c)] = r() < .5 ? "D" : "G"; }
  if (spec.ajouter && spec.ajouter(fixes, r, prendre) === false) return rejet("L27");   // éléments propres à la spec
  { const { corps } = B.tuyaux({ fixes }); for (let i = libres.length - 1; i >= 0; i--) if (corps.has(B.cle(...libres[i]))) libres.splice(i, 1); }
  if (spec.bouton) {
    const o = prendre(([, y]) => y > 0 && y < h - 1), t = prendre(([, y]) => y > 1);
    if (!o || !t) return rejet("L31");
    fixes[B.cle(...o)] = "O"; fixes[B.cle(...t)] = "T";
  }
  const couleurs = B.COULEURS.slice(0, spec.billes);
  const departs = r.melange([...Array(l).keys()]).slice(0, couleurs.length);
  const niveau = { l, h, fixes };
  couleurs.forEach((c, i) => (niveau[c] = { depart: departs[i], arrivee: -1 }));
  // chaque pièce est posée sur le trajet du moment : elle sert forcément à quelque chose
  const pieces = [], types = r.melange((spec.types || Array.from({ length: spec.pieces }, (_, i) => (i < (spec.bascules || 0) ? "bascule" : "rampe"))).slice());
  const { corps } = B.tuyaux(niveau);
  for (const type of types) {
    const vues = new Set();
    for (const e of B.simuler(niveau, pieces).etapes) for (const b of e.billes) if (b.y >= 0 && b.y < h) vues.add(B.cle(b.x, b.y));
    const cases = [...vues].filter((k) => !fixes[k] && !corps.has(k) && !pieces.some((p) => B.cle(p.x, p.y) === k));
    // parmi les places possibles, une où toutes les billes finissent encore dans un godet
    const essais = r.melange(cases.flatMap((k) => [1, -1].map((d) => [k, d])));
    const bon = essais.find(([k, d]) => {
      const [x, y] = k.split(",").map(Number);
      return B.simuler(niveau, [...pieces, { x, y, type, d }]).etapes.at(-1).billes.every((b) => b.fini);
    });
    if (!bon) return rejet("place");
    const [x, y] = bon[0].split(",").map(Number);
    pieces.push({ x, y, type, d: bon[1] });
  }
  const essai = B.simuler(niveau, pieces);
  const fin = essai.etapes[essai.etapes.length - 1].billes;
  if (fin.some((b) => !b.fini)) return rejet("L51");
  const arrivees = fin.map((b) => b.x);
  if (new Set(arrivees).size !== arrivees.length) return rejet("L53");           // un trou par bille
  couleurs.forEach((c, i) => (niveau[c].arrivee = arrivees[i]));
  const stock = {};
  for (const p of pieces) stock[p.type] = (stock[p.type] || 0) + 1;
  niveau.stock = stock;
  if (spec.construireSeul) return { niveau, pieces };
  const vide = B.simuler(niveau, []);
  if (vide.gagne) return rejet("L59");
  // chaque bille doit avoir besoin d'aide : sans pièce, aucune ne tombe seule dans son trou
  if (Object.values(vide.raisons).some((x) => x === "ok") && spec.billes > 1 && spec.exigeant !== false) return rejet("L61");
  const rech = B.resoudreVite(niveau, stock, spec.limite || 4e5);
  if (rech.coupe || !rech.solutions.length) return rejet("L63");
  if (rech.solutions.some((s) => s.length < spec.pieces)) return rejet("L64");     // une pièce serait inutile
  if (stock.bascule && B.resoudreVite(niveau, { ...stock, bascule: 0, rampe: (stock.rampe || 0) + stock.bascule }, 2e5).solutions.length) return rejet("L65");
  if (stock.tremplin && B.resoudreVite(niveau, { ...stock, tremplin: 0, rampe: (stock.rampe || 0) + stock.tremplin }, 2e5).solutions.length) return rejet("L66");
  if (spec.utile && !spec.utile(niveau, rech, pieces)) return rejet("L67");
  const bouton = Object.keys(fixes).find((k) => fixes[k] === "O");
  if (bouton) {
    const sans = { ...fixes }; delete sans[bouton];
    if (B.resoudreVite({ ...niveau, fixes: sans }, stock, 2e5).solutions.length) return rejet("L71");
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

module.exports = { hasard, essayer, trouver, mesurer, rejets };

/**
 * Affine un niveau dont on connaît une solution : tant qu'il existe une solution plus courte, ou trop de
 * solutions, on pose un bloc sur le trajet d'une solution indésirable (hors du trajet de la bonne).
 * → niveau (avec .solution et .mesure) ou null.
 */
function affiner(niveau, solution, { maxSol = 3, limite = 3e5, tours = 40 } = {}, r) {
  const k = solution.length;
  const cases = (n, p) => {
    const v = new Set();
    for (const e of B.simuler(n, p).etapes) for (const b of e.billes) if (b.y >= 0 && b.y < n.h) v.add(B.cle(b.x, b.y));
    return v;
  };
  for (let t = 0; t < tours; t++) {
    const cle = (s) => s.map((p) => B.cle(p.x, p.y) + p.type[0] + p.d).sort().join(" ");
    const bonne = cle(solution);
    // d'abord les solutions plus courtes (recherche peu profonde, rapide), puis le nombre de solutions
    let rech = B.resoudreVite(niveau, niveau.stock, limite, Infinity, k - 1);
    if (rech.coupe) return rejet("aff-coupe1");
    let genantes = rech.solutions;
    if (!genantes.length) {
      rech = B.resoudreVite(niveau, niveau.stock, limite, maxSol + 1);
      if (rech.noeuds > limite) return rejet("aff-coupe2");
      if (rech.solutions.length <= maxSol) { niveau.solution = solution; niveau.mesure = mesurer(niveau, rech); return niveau; }
      genantes = rech.solutions.filter((s) => cle(s) !== bonne);
    }
    const garder = cases(niveau, solution);
    for (const p of solution) garder.add(B.cle(p.x, p.y));
    // au-dessus d'un tremplin de la bonne solution, la place du saut reste libre
    for (const p of solution) if (p.type === "tremplin") for (const dx of [1, 2]) garder.add(B.cle(p.x + dx * p.d, p.y - 1));
    const s = r.choix(genantes);
    const visees = cases(niveau, s);
    for (const p of s) for (const dx of [-1, 1]) visees.add(B.cle(p.x + dx, p.y));      // ou à côté d'une de ses pièces
    const libres = [...visees].filter((c) => { const [x, y] = c.split(",").map(Number); return x >= 0 && x < niveau.l && y > 0 && y < niveau.h; }).filter((c) => !garder.has(c) && !niveau.fixes[c] && !B.tuyaux(niveau).corps.has(c));
    if (!libres.length) return rejet("aff-libres");
    const c = r.choix(libres);
    const essai = { ...niveau, fixes: { ...niveau.fixes, [c]: "#" } };
    if (!B.simuler(essai, solution).gagne) { rejet("aff-casse"); continue; }
    niveau = essai;
  }
  return rejet("aff-tours");
}
module.exports.affiner = affiner;
module.exports.construire = (spec, r) => essayer({ ...spec, construireSeul: true }, r);
