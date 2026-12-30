// Recherche exacte et rapide de toutes les solutions, et mesure de la réflexion demandée.
//
// On suit la bille au lieu d'essayer toutes les cases : à chaque case libre qu'elle atteint pour la première fois, on
// choisit « vide » ou une pièce, et la case ne change plus ensuite. Une bille arrêtée ou tombée dans le mauvais trou
// coupe tout de suite la branche. Environ 500 fois plus rapide que B.resoudreVite, mêmes solutions minimales (contrôlé
// par verifier-niveaux.cjs). Les règles sont celles de moteur.js : toute règle changée là-bas se change ici.
// Exception : un niveau qui a une pièce d'après le 200 (levier, canon, bloc coulissant, bloc fissuré) ou un ordre de départ
// passe par `rejouer`, qui interroge moteur.js lui-même. Plus lent, mais aucune règle à recopier.
const B = require("../moteur.js");
const TYPES = B.TYPES;                     // rampe, bascule, tremplin, verre, mur (le mur ne sert qu'avec un canon, donc dans `rejouer`)
const [RAMPE, BASCULE, TREMPLIN, VERRE] = [0, 1, 2, 3];
const PORTES = ["r", "b", "v"];            // dans l'ordre de B.COULEURS
const INCONNUE = 0, VIDE = 1;              // état d'une case ; une pièce : 2 + 2 × type + (1 si vers la droite)
const code = (type, d) => 2 + 2 * type + (d > 0 ? 1 : 0);

/**
 * Toutes les façons de poser au plus `max` pièces du stock qui font gagner, chaque pièce étant touchée par une bille.
 * options : max, base (pièces déjà posées), billes (nombre de billes jouées), limite (nœuds), maxSol.
 * → { solutions, noeuds, coupe } ; coupe : une limite a été atteinte, la liste peut être incomplète.
 */
function chercher(niveau, stock = niveau.stock, options = {}) {
  if (niveau.ordre || Object.values(niveau.fixes || {}).some((v) => /^[LJjCcR=F]$/.test(v))) return rejouer(niveau, stock, options);
  const { l, h } = niveau, N = l * h, fixes = new Array(N).fill(""), corps = new Uint8Array(N), depart = new Int8Array(N);
  const tubes = B.tuyaux(niveau), index = (k) => { const [x, y] = k.split(",").map(Number); return y * l + x; };
  for (const [k, v] of Object.entries(niveau.fixes || {})) {
    const i = index(k); fixes[i] = v;
    depart[i] = v === "D" ? code(RAMPE, 1) : v === "G" ? code(RAMPE, -1) : v === "A" ? code(BASCULE, 1) : v === "a" ? code(BASCULE, -1) : VIDE;
  }
  for (const k of tubes.corps) { corps[index(k)] = 1; depart[index(k)] = VIDE; }
  for (const p of options.base || []) depart[p.y * l + p.x] = code(TYPES.indexOf(p.type), p.d);
  const couleurs = B.COULEURS.filter((c) => niveau[c]).slice(0, options.billes || 3);
  const reste = TYPES.map((t) => stock[t] || 0), pose = [], solutions = [];
  const max = options.max ?? reste.reduce((a, b) => a + b, 0), limite = options.limite || 3e6, maxSol = options.maxSol || Infinity;
  let noeuds = 0, coupe = false;

  function lacher(k, etat) {
    if (k === couleurs.length) { solutions.push(pose.map((p) => ({ ...p }))); if (solutions.length >= maxSol) coupe = true; return; }
    suivre(k, niveau[couleurs[k]].depart, -1, etat, false, 0);
  }
  /** Suit la bille k depuis (x, y) ; etat : { violette, orange, inverse, coups, faits (portes refermées, portillons rabattus), cases }. */
  function suivre(k, x, y, etat, compte, t) {
    const cases = etat.cases, porte = PORTES[B.COULEURS.indexOf(couleurs[k])];
    const bloque = (x, y, parDessus) => {
      const i = y * l + x, f = fixes[i];
      if (f === "#" || (f === "U" && etat.faits[i])) return true;
      if ((f === "T" && !etat.violette) || (f === "Q" && !etat.orange)) return true;
      if (PORTES.includes(f) && f !== porte) return true;
      return !!corps[i] || f[0] === "S" || (f[0] === "E" && !parDessus);
    };
    const quitter = (i) => {
      const f = fixes[i];
      if (f === "U") etat.faits[i] = 1;
      if ((f === "W" || f === "M") && !etat.faits[i]) { etat.faits[i] = 1; cases[i] = code(RAMPE, f === "W" ? 1 : -1); }
    };
    const effet = (i) => {
      const f = fixes[i];
      if (f === "K" && !compte) { compte = true; if (++etat.coups >= 2) etat.violette = true; }
      if (f === "O") etat.violette = true;
      if (f === "P") etat.orange = true;
      if (f === "I") etat.inverse = !etat.inverse;
    };
    const entrer = (nx, ny) => {
      if (y >= 0) quitter(y * l + x);
      if (ny < h) effet(ny * l + nx);
      x = nx; y = ny;
    };
    const tomber = () => { if (y + 1 < h && bloque(x, y + 1, true)) return false; entrer(x, y + 1); return true; };
    /** Passe dans la case d'à côté, si elle est libre et sans pièce (elle le restera). */
    const glisser = (d) => {
      const nx = x + d, j = y * l + nx;
      if (nx < 0 || nx >= l || bloque(nx, y) || cases[j] > VIDE) return false;
      cases[j] = VIDE; return true;
    };
    for (; t < 4 * N; t++) {
      if (y === h) { if (x === niveau[couleurs[k]].arrivee) lacher(k + 1, etat); return; }
      if (y < 0) { if (!tomber()) return; continue; }
      const i = y * l + x, f = fixes[i];
      if (f[0] === "E") { entrer(...tubes.t[f[1]].sortie); continue; }
      if (f === ">" || f === "<") {
        const d = (f === ">" ? 1 : -1) * (etat.inverse ? -1 : 1);
        if (!glisser(d)) return;
        entrer(x + d, y); continue;
      }
      if (cases[i] === INCONNUE) {
        if (++noeuds > limite) { coupe = true; return; }
        if (pose.length < max) for (let type = 0; type < TYPES.length; type++) for (const d of reste[type] > 0 ? [1, -1] : []) {
          reste[type]--; pose.push({ x, y, type: TYPES[type], d });
          const copie = { ...etat, faits: etat.faits.slice(), cases: cases.slice() };
          copie.cases[i] = code(type, d);
          suivre(k, x, y, copie, compte, t);
          pose.pop(); reste[type]++;
          if (coupe) return;
        }
        cases[i] = VIDE;
      }
      const piece = cases[i];
      if (piece === VIDE) { if (!tomber()) return; continue; }
      const type = (piece - 2) >> 1, d = piece & 1 ? 1 : -1;
      if (type === TREMPLIN) {
        const nx = x + 2 * d;
        if (y === 0 || nx < 0 || nx >= l || fixes[(y - 1) * l + x][0] === "S") return;
        for (const a of [x + d, nx]) {      // la courbe du saut : rien au-dessus, sauf ce qu'une bille traverse en tombant
          const j = (y - 1) * l + a;
          if (bloque(a, y - 1) || cases[j] > VIDE || (fixes[j] && !"TQUOPKIrbvWM".includes(fixes[j]))) return;
          cases[j] = VIDE;
        }
        if (bloque(nx, y, true)) return;
        for (const a of [x + d, nx]) { quitter((y - 1) * l + a); effet((y - 1) * l + a); }   // traversés en sautant
        entrer(nx, y);
        if (fixes[y * l + x][0] === "E" && !tomber()) return;
        continue;
      }
      if (!glisser(d)) return;
      if (type === BASCULE) cases[i] = piece ^ 1;
      if (type === VERRE) cases[i] = VIDE;
      entrer(x + d, y);
      if (!"<>".includes(fixes[y * l + x] || "#") && !tomber()) return;
    }
  }
  lacher(0, { violette: false, orange: false, inverse: false, coups: 0, faits: new Uint8Array(N), cases: depart });
  return { solutions, noeuds, coupe };
}

/** Même recherche, avec moteur.js pour seule règle : il s'arrête (`sonde`) dès qu'une bille atteint une case dont on n'a pas
 *  encore décidé ce qu'elle contient ; on essaie alors « vide » puis chaque pièce, et on relance. */
function rejouer(niveau, stock, options) {
  const niv = { ...niveau, _tuyaux: B.tuyaux(niveau) }, base = options.base || [], pose = [...base], solutions = [];
  const reste = Object.fromEntries(TYPES.map((t) => [t, stock[t] || 0])), max = options.max ?? TYPES.reduce((a, t) => a + reste[t], 0);
  const limite = options.limite || 3e6, maxSol = options.maxSol || Infinity;
  let noeuds = 0, coupe = false;
  (function essayer(vides) {
    if (coupe) return;
    if (++noeuds > limite) { coupe = true; return; }
    const r = B.simuler(niv, pose, true, { vides: new Set(vides), billes: options.billes || 0, fait: 0, mur: reste.mur > 0 });
    if (r.perdu) return;
    if (!r.question) { solutions.push(pose.slice(base.length).map((p) => ({ ...p }))); if (solutions.length >= maxSol) coupe = true; return; }
    const [x, y] = r.question;
    if (pose.length - base.length < max) for (const type of TYPES) for (const d of reste[type] > 0 ? (type === "mur" ? [1] : [1, -1]) : []) {
      reste[type]--; pose.push({ x, y, type, d }); essayer(vides); pose.pop(); reste[type]++;
      if (coupe) return;
    }
    essayer([...vides, B.cle(x, y)]);
  })([]);
  return { solutions, noeuds, coupe };
}

/** Garde les solutions sans pièce inutile (aucune partie de la pose ne gagne déjà). */
function minimales(niveau, solutions) {
  return solutions.filter((s) => {
    for (let m = 0; m < (1 << s.length) - 1; m++) if (B.simuler(niveau, s.filter((_, i) => m >> i & 1), true).gagne) return false;
    return true;
  });
}

/** Un nombre au-dessus duquel on n'examine qu'un échantillon régulier des façons de régler une bille. */
const ECHANTILLON = 40;
/**
 * Chance de réussir sans réfléchir : le joueur règle les billes l'une après l'autre, chacune avec le moins de pièces
 * possible (au hasard parmi les façons les plus courtes), sans jamais revenir en arrière. 1 : le niveau se fait tout
 * seul, même s'il n'a qu'une solution ; 0 : il faut prévoir l'effet d'une bille sur les suivantes.
 * (Sébastien, 26/12 : les anciens défis, à solution unique, étaient « plus simples que les autres » ; 10 sur 12 étaient à 1.)
 */
function chanceSansReflechir(niveau, limite = 3e5) {
  const couleurs = (niveau.ordre || B.COULEURS).filter((c) => niveau[c]);
  let coupe = false;
  const regler = (k, base, stock) => {
    if (k === couleurs.length) return 1;
    const total = TYPES.reduce((a, t) => a + (stock[t] || 0), 0);
    let facons = [];
    for (let max = 0; max <= total && !facons.length; max++) {
      const r = chercher(niveau, stock, { base, max, billes: k + 1, limite });
      if (r.coupe) coupe = true;
      facons = r.solutions;
    }
    if (facons.length > ECHANTILLON) { const pas = Math.ceil(facons.length / ECHANTILLON); facons = facons.filter((_, i) => i % pas === 0); }
    let somme = 0;
    for (const p of facons) {
      const suite = { ...stock };
      for (const q of p) suite[q.type]--;
      somme += regler(k + 1, [...base, ...p], suite);
    }
    return facons.length ? somme / facons.length : 0;
  };
  const chance = regler(0, [], { ...niveau.stock });
  return { chance, coupe };
}

module.exports = { chercher, rejouer, minimales, chanceSansReflechir };
