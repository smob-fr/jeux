// Niveaux 201 à 400 (maquette validée par Sébastien le 28/12 : « il faut que tu mixes vraiment tout ce que tu as en stock »,
// « ne fais pas des niveaux trop durs non plus, il faut que les gens puissent passer de niveau en niveau »).
// Appelé par generer-niveaux.cjs. Les mécanismes se posent sur le trajet des billes, au fur et à mesure qu'elles avancent :
// chacun sert donc presque toujours ; on contrôle ensuite qu'il est indispensable, que rien ne se traverse et que le niveau
// a la difficulté voulue (recherche.cjs › chanceSansReflechir).
const B = require("../moteur.js"), G = require("./generateur.cjs"), R = require("./recherche.cjs"), { controler } = require("./traversees.cjs");

const DE = 201, A = 400;
/** Arrivée de chaque nouveauté : une tous les 30 à 35 niveaux, avec sa fiche et un niveau simple. */
const ARRIVEES = { 201: "levier", 231: "canon", 261: "choix", 291: "coulisse", 326: "reparer", 361: "plomb" };
/** Mécanismes : ce que chacun pose. Avant les billes : tapis, tuyau, coulisse, mur. Sur leur trajet : le reste, dans l'ordre. */
const MECANISMES = {
  bouton: ["O", "T"], orange: ["P", "Q"], cadenas: ["K", "T"], aiguillage: ["A"], passage: ["U"], portillon: ["W"], visse: ["D"],
  levier: ["L", "J"], canon: ["C"], plomb: ["F"], porte: ["r"], inverseur: ["I"], tapis: [], tuyau: [], coulisse: [], mur: [],
};
/** Combien de fois chacun revient dans la pioche (les plus récents un peu plus). */
const POIDS = { bouton: 3, orange: 2, cadenas: 2, aiguillage: 3, passage: 3, portillon: 3, visse: 2, porte: 2, inverseur: 3, tapis: 2, tuyau: 2, mur: 2, levier: 4, canon: 4, coulisse: 4, plomb: 5 };
const DEPUIS = { levier: 201, canon: 231, coulisse: 291, plomb: 361 };
/** Le mur (Sébastien, 30/12 : seul un mur arrête un tir) : ces niveaux comptaient sur une rampe face au canon. Le premier l'explique. */
const AVEC_MUR = { 234: { mecanismes: ["canon", "portillon"], pieces: [3, 3], chance: [.25, .8], fiches: ["anticanon"] }, 296: { mecanismes: ["canon", "aiguillage"] },
  314: { mecanismes: ["canon", "inverseur"] }, 319: { mecanismes: ["canon", "aiguillage"], billes: [3] } };
const PERMUTATIONS = [["rouge", "bleue", "verte"], ["rouge", "verte", "bleue"], ["bleue", "rouge", "verte"], ["bleue", "verte", "rouge"], ["verte", "rouge", "bleue"], ["verte", "bleue", "rouge"]];

/** Contre la montre : environ 1 niveau sur 10, faciles, jamais à côté d'un défi. */
const CHRONO = Object.fromEntries(Array.from({ length: 20 }, (_, i) => 203 + 10 * i).map((n) => [n, { chrono: n < 300 ? 12 : 15 }]));

/** Mécanismes choisis à la main : les niveaux durs et ceux où la pioche donnait un mélange introuvable (deux cadenas et bloc
 *  coulissant). 300 et 400, comme le 200 que Sébastien aime : inverseur, tapis et réaction en chaîne. */
const CHOISIS = { 220: ["levier", "inverseur"], 230: ["levier", "passage"], 280: ["canon", "levier"], 300: ["inverseur", "levier", "portillon"], 309: ["coulisse", "visse"],
  312: ["coulisse", "passage"], 330: ["coulisse", "portillon"], 370: ["plomb", "portillon"], 380: ["plomb", "aiguillage"], 390: ["plomb", "levier"], 400: ["inverseur", "canon", "aiguillage"] };

/** La sorte de chaque niveau. Facile environ 1 sur 3, un niveau plus dur tous les 10, un défi tous les 20, un facile juste après. */
function sorte(n) {
  if (ARRIVEES[n]) return "arrivee";
  if (n % 20 === 0) return "defi";
  if (n % 10 === 0) return "dur";
  if (CHRONO[n] || (n > A && n % 10 === 3)) return "chrono";
  if (n > 261 && n % 10 === 7) return "choix";
  if (n > 326 && (n % 10 === 4 || n === 329 || n === 359)) return "reparer";
  if (n % 20 === 8) return "pose";
  if (n % 20 === 6) return "maxi";
  if (n % 10 === 2 || n % 20 === 15) return "grand";
  return n % 10 === 1 || n % 10 === 5 || n % 10 === 8 ? "facile" : "moyen";
}
/** Réglages par sorte : pièces, billes, taille, chance de réussir sans réfléchir (plus elle est basse, plus il faut prévoir). */
const SORTES = {
  arrivee: { classe: "f", pieces: [3, 3], billes: [2], tailles: [[6, 6], [6, 7]], chance: [.25, .8], maxSol: 4, mecanismes: 0 },
  facile: { classe: "f", pieces: [3, 3], billes: [2, 2, 3], tailles: [[6, 6], [6, 7], [5, 7]], chance: [.3, .85], maxSol: 6, mecanismes: [1, 2] },
  moyen: { classe: "m", pieces: [3, 4], billes: [2, 3], tailles: [[6, 7], [6, 7], [6, 8]], chance: [.1, .45], maxSol: 5, mecanismes: [2, 3] },
  dur: { classe: "d", pieces: [4, 4], billes: [2, 3], tailles: [[6, 7], [6, 8]], chance: [.03, .15], maxSol: 4, mecanismes: [2, 3], chaine: 1 },
  defi: { classe: "defi", pieces: [4, 4], billes: [3], tailles: [[6, 7], [6, 8]], chance: [0, .05], maxSol: 1, mecanismes: [2, 3], chaine: 1, nom: "Défi" },
  chrono: { classe: "chrono", pieces: [3, 3], billes: [2], tailles: [[6, 6], [5, 6]], chance: [.4, 1], maxSol: 8, mecanismes: [1, 1] },
  choix: { classe: "m", pieces: [3, 3], billes: [3], tailles: [[6, 7]], chance: [.15, 1], maxSol: 6, mecanismes: [1, 1], nom: "À toi l'ordre" },
  reparer: { classe: "m", pieces: [4, 5], billes: [2, 3], tailles: [[6, 7], [6, 8]], mecanismes: [1, 2], nom: "Répare la machine" },
  pose: { classe: "g", pieces: [6, 6], billes: [2, 3], tailles: [[7, 8], [7, 9]], mecanismes: [0, 1], nom: "Tout est posé" },
  grand: { classe: "g", pieces: [3, 4], billes: [2, 3], tailles: [[7, 9]], chance: [.1, .7], maxSol: 8, mecanismes: [2, 2] },
  maxi: { classe: "x", pieces: [3, 4], billes: [2, 3], tailles: [[8, 11]], chance: [.1, .8], maxSol: 12, mecanismes: [2, 3] },
};
/** Au-delà, un niveau est trop long à contrôler : on en cherche un autre. */
const LIMITE = 25000;

/** Les mécanismes de chaque niveau, tirés d'une pioche qui se vide avant de se remplir : tout revient régulièrement. */
function plan() {
  const p = {}, r = G.hasard(20281228);
  let pioche = [], avant = "";
  const tirer = (n, exclus) => {
    for (let t = 0; t < 2; t++) {
      const i = pioche.findIndex((m) => !(DEPUIS[m] > n) && !exclus.includes(m) && !(exclus.includes("tapis") && m === "inverseur"));
      if (i >= 0) return pioche.splice(i, 1)[0];
      pioche = [...pioche, ...r.melange(Object.entries(POIDS).flatMap(([m, k]) => (DEPUIS[m] > n ? [] : Array(k).fill(m))))];
    }
  };
  for (let n = DE; n <= A; n++) {
    const s = sorte(n), S = SORTES[s], a = ARRIVEES[n], [mini, maxi] = S.mecanismes || [0, 0], meca = [];
    if (a && MECANISMES[a]) meca.push(a);
    if (a === "choix") meca.push("portillon");
    if (a === "reparer") meca.push("aiguillage");
    // le niveau qui suit une arrivée, puis un sur trois pendant 15 niveaux, reprend la nouveauté
    const neuf = Object.entries(DEPUIS).find(([m, d]) => n > d && n <= d + 15 && (n - d === 1 || (n - d) % 3 === 0));
    if (neuf && maxi) meca.push(neuf[0]);
    // incompatibles : deux mécanismes qui ouvrent la même porte violette, deux murs, tuyau et mur sur la même largeur
    const exclus = () => [...meca, ...(meca.some((m) => ["bouton", "cadenas", "mur"].includes(m)) ? ["bouton", "cadenas", "mur"] : []), ...(["chrono", "choix", "facile"].includes(s) ? ["mur"] : []),
      ...(s === "pose" ? ["mur", "tuyau", "orange", "cadenas", "coulisse", "plomb", "canon"] : []), avant];
    for (const k = r.entier(mini, maxi); meca.length < k;) meca.push(tirer(n, exclus()));
    if (!a) avant = meca[0] || "";
    p[n] = { sorte: s, ...S, mecanismes: meca, ...(CHRONO[n] && s === "chrono" ? CHRONO[n] : {}), fiches: a ? [a] : [] };
  }
  for (const n in CHOISIS) p[n].mecanismes = CHOISIS[n];
  for (const n of [300, 400]) p[n].chaine = 2;
  for (const n in AVEC_MUR) Object.assign(p[n], { mur: true }, AVEC_MUR[n]);
  return p;
}

const COTES = { A: ["A", "a"], W: ["W", "M"], D: ["D", "G"], J: ["J", "j"], C: ["C", "c"] };
/** Lâche les billes dans un plateau vide et décide de chaque case au moment où une bille y arrive : vide, mécanisme ou
 *  pièce. → { niveau, pieces } ou null. */
function construire(spec, r) {
  const [l, h] = r.choix(spec.tailles), nb = r.choix(spec.billes), k = r.entier(...spec.pieces), f = {}, meca = spec.mecanismes;
  const vide = (x, y) => x >= 0 && x < l && y >= 1 && y < h && !f[B.cle(x, y)];
  const ligne = (combien, bas = h - 1) => { const y = r.entier(1, bas), x = r.entier(0, l - combien); return Array.from({ length: combien }, (_, i) => [x + i, y]); };
  const aMettre = meca.flatMap((m) => MECANISMES[m]);
  if (meca.includes("levier") && r() < .4) aMettre.push("J");
  if (meca.includes("plomb") && r() < .4) aMettre.push("F");
  const colonnes = r.melange([...Array(l).keys()]).slice(0, nb), couleurs = B.COULEURS.slice(0, nb), n = { l, h, fixes: f };
  couleurs.forEach((c, i) => (n[c] = { depart: colonnes[i], arrivee: -1 }));
  for (const m of meca) {
    if (m === "tapis" || m === "inverseur") { const cases = ligne(r.choix([2, 2, 3])), d = r.choix([">", "<"]); if (!cases.every(([x, y]) => vide(x, y))) return null; for (const c of cases) f[B.cle(...c)] = d; }
    if (m === "coulisse") { const cases = ligne(2), i = r.entier(0, 1); if (!cases.every(([x, y]) => vide(x, y))) return null; f[B.cle(...cases[i])] = "R"; f[B.cle(...cases[1 - i])] = "="; }
    if (m === "tuyau") {
      const x = r.entier(0, l - 1), y = r.entier(1, h - 4), x2 = r.entier(0, l - 1), y2 = y + r.entier(1, 2);
      if (x === x2 || Math.abs(x - x2) > 3) return null;
      const t = { [B.cle(x, y)]: "E1", [B.cle(x2, y2)]: "S1" };
      if ([...Object.keys(t), ...B.tuyaux({ fixes: t }).corps].some((c) => f[c])) return null;
      Object.assign(f, t);
    }
    if (m === "mur") {                                  // une rangée de blocs, une porte par bille ; parfois une violette, ouverte par une bille d'avant
      const y = r.entier(3, h - 2), portes = r.melange([...Array(l).keys()]).slice(0, nb), violette = r() < .5 ? nb - 1 : -1;
      for (let x = 0; x < l; x++) { if (!vide(x, y)) return null; f[B.cle(x, y)] = "#"; }
      portes.forEach((x, i) => (f[B.cle(x, y)] = i === violette ? "T" : "rbv"[i]));
      if (violette >= 0) aMettre.push("O");
    }
  }
  const { corps } = B.tuyaux(n);
  if (meca.includes("plomb")) n.plomb = r.choix(couleurs.slice(0, nb - 1));
  if (spec.sorte === "choix" || spec.fiches.includes("choix")) { n.choix = true; n.ordre = r.choix(PERMUTATIONS.slice(1)); }
  const types = Array(k).fill("rampe");
  if (r() < .45) types[0] = "tremplin";
  if (r() < (spec.varie ? .5 : .3)) types[1] = r.choix(["verre", "bascule"]);
  if (spec.sorte === "pose") types[2] = "bascule";
  const reste = spec.fiches.length ? types.fill("rampe") : r.melange(types), pieces = [], vides = [], part = k / (nb * h * .75);
  let mur = !!spec.mur;                                  // il se pose dans la ligne de tir, à la place d'une rampe
  if (mur) reste.splice(Math.max(0, reste.indexOf("rampe")), 1);
  for (let e = 0; e < 40 + l * h; e++) {
    const s = { vides: new Set(vides), libre: true, billes: 0, fait: 0, mur }, q = B.simuler(n, pieces, true, s);
    if (q.perdu) return null;
    if (!q.question) return mur || reste.length || aMettre.length ? null : { niveau: n, pieces };
    if (q.vol) {
      if (r() < .35) { mur = false; pieces.push({ x: q.question[0], y: q.question[1], type: "mur", d: 1 }); } else vides.push(B.cle(...q.question));
      continue;
    }
    const [x, y] = q.question, c = B.cle(x, y), bille = (n.ordre || B.COULEURS)[s.fait];
    if (aMettre.length && y > 0 && r() < .3) {
      const pose = Object.values(f), v = r.choix(aMettre);
      const attend = (v === "F" && n.plomb !== bille) || (v === "T" && !pose.includes("O") && !pose.includes("K")) || (v === "Q" && !pose.includes("P")) || (v === "O" && meca.includes("mur") && s.fait >= nb - 1);
      if (!attend) { aMettre.splice(aMettre.indexOf(v), 1); f[c] = v === "r" ? { rouge: "r", bleue: "b", verte: "v" }[bille] : v === "C" ? (x < l / 2 ? "C" : "c") : r.choix(COTES[v] || [v]); continue; }
    }
    if (reste.length) {                                // une rampe juste à côté d'un bloc coulissant le pousse
      const d = [1, -1].find((d) => f[B.cle(x + d, y)] === "R" && f[B.cle(x + 2 * d, y)] === "=");
      if (d && reste.includes("rampe") && r() < .7) { reste.splice(reste.indexOf("rampe"), 1); pieces.push({ x, y, type: "rampe", d }); continue; }
      if (r() < part) { pieces.push({ x, y, type: reste.pop(), d: r.choix([1, -1]) }); continue; }
    }
    if (corps.has(c)) return null;
    vides.push(c);
  }
  return null;
}

const cleSolution = (s) => s.map((p) => B.cle(p.x, p.y) + p.type + p.d).sort().join(" ");
const gagne = (n, p) => B.simuler(n, p, true).gagne;
const ordres = (n) => (n.choix ? PERMUTATIONS.map((ordre) => ({ ...n, ordre })) : [n]);
/** Des blocs hors du trajet suppriment les solutions trop courtes, puis celles en trop. → les solutions, ou null. */
function affiner(n, pieces, maxSol, r) {
  const k = pieces.length, bonne = cleSolution(pieces);
  for (let t = 0; t < 14; t++) {
    let gene = null, total = 0;
    for (const m of ordres(n)) {
      const court = R.chercher(m, n.stock, { max: k - 1, maxSol: 1, limite: LIMITE });
      if (court.solutions.length) { gene = [m, court.solutions[0]]; break; }
      if (court.coupe) return null;
      const s = R.chercher(m, n.stock, { maxSol: maxSol + 2, limite: LIMITE });
      if (s.coupe && s.solutions.length < maxSol + 2) return null;
      total += s.solutions.length;
      const autre = s.solutions.find((q) => m.ordre !== n.ordre || cleSolution(q) !== bonne);
      if (autre && (total > maxSol || (n.choix && m.ordre === PERMUTATIONS[0]))) { gene = [m, autre]; break; }
    }
    if (!gene) return total;
    const pas = [...new Set(B.simuler(...gene).etapes.flatMap((e) => e.billes).filter((b) => b.y > 0 && b.y < n.h).map((b) => B.cle(b.x, b.y)))];
    const libres = r.melange(pas.filter((c) => !n.fixes[c] && !pieces.some((p) => B.cle(p.x, p.y) === c)));
    const c = libres.find((c) => gagne({ ...n, fixes: { ...n.fixes, [c]: "#" } }, pieces));
    if (!c || Object.values(n.fixes).filter((v) => v === "#").length > n.l * n.h / 5 + (Object.values(n.fixes).some((v) => "rbv".includes(v)) ? 5 : 0)) return null;
    n.fixes[c] = "#";
  }
  return null;
}

/** Ce que devient le niveau sans chaque élément : s'il se gagne encore, l'élément ne sert à rien. */
function variantes(n) {
  const v = [], avec = (c, w) => { const f = { ...n.fixes }; if (w) f[c] = w; else delete f[c]; return { ...n, fixes: f }; };
  for (const [c, t] of Object.entries(n.fixes)) {
    if ("OKPIL".includes(t)) v.push([c, avec(c, null)]);
    if ("rbvTQURFCc".includes(t)) v.push([c, avec(c, "#")]);
    if ("WM".includes(t)) v.push([c, avec(c, null)], [c, avec(c, t === "W" ? "D" : "G")]);
    if ("Aa".includes(t)) v.push([c, avec(c, "D")], [c, avec(c, "G")]);
    if ("DGJj".includes(t)) v.push([c, avec(c, "#")]);
    if (t[0] === "E") { const m = avec(c, "#"); delete m.fixes[Object.keys(n.fixes).find((k) => n.fixes[k] === "S" + t[1])]; v.push([c, m]); }
  }
  return v;
}
/** Vrai si chaque élément et chaque sorte de pièce est indispensable. */
function toutSert(n) {
  const possible = (m, stock = n.stock) => { const s = R.chercher(m, stock, { maxSol: 1, limite: LIMITE * 2 }); return s.solutions.length > 0 || s.coupe; };
  if (variantes(n).some(([, m]) => possible(m))) return false;
  const vus = new Set(B.simuler(n, n.solution).etapes.flatMap((e) => e.billes).map((b) => B.cle(b.x, b.y))), tapis = Object.keys(n.fixes).filter((c) => "<>".includes(n.fixes[c]));
  if (tapis.length && !tapis.some((c) => vus.has(c))) return false;
  return ["bascule", "tremplin", "verre", "mur"].every((t) => !n.stock[t] || !possible(n, { ...n.stock, [t]: 0, rampe: (n.stock.rampe || 0) + n.stock[t] }));
}
/** Ce qui se lirait mal : une bille tirée par le canon qui survole autre chose que du vide, ou un tir d'une seule case. */
function volClair(n, pieces) {
  const pas = B.simuler(n, pieces).etapes;
  for (const [c, v] of Object.entries(n.fixes)) if ("Cc".includes(v)) {
    const [x, y] = c.split(",").map(Number);
    let long = 0;
    for (let i = 0; i < pas[0].billes.length; i++) {
      const suite = pas.map((e) => e.billes[i]), j = suite.findIndex((b) => b.x === x && b.y === y);
      if (j < 0) continue;
      const vol = [];
      for (let m = j + 1; m < suite.length && suite[m].y === y; m++) if (suite[m].x !== vol.at(-1)?.x) vol.push(suite[m]);
      if (vol.some((b) => !"=RFrbv".includes(n.fixes[B.cle(b.x, b.y)] || "="))) return false;
      long = Math.max(long, new Set(vol.map((b) => b.x)).size);
    }
    if (long < 2) return false;
  }
  return true;
}
/** Nombre de billes qui ont besoin de ce qu'une bille d'avant a fait. */
function maillons(n, pieces) {
  const noms = (n.ordre || B.COULEURS).filter((c) => n[c]);
  return noms.slice(1).filter((c, j) => { const m = { ...n }; for (const a of noms.slice(0, j + 1)) delete m[a]; return B.simuler(m, pieces, true).raisons[c] !== "ok"; }).length;
}

/** Tout est posé : une seule orientation des pièces gagne, au moins 3 sont mal tournées au départ. */
function tourner(n, pieces, r) {
  const k = pieces.length;
  let gagnes = 0;
  for (let m = 0; m < 1 << k; m++) if (gagne(n, pieces.map((q, i) => ({ ...q, d: m >> i & 1 ? 1 : -1 }))) && ++gagnes > 1) return null;
  n.poses = pieces.map((q) => ({ ...q, d: r() < .6 ? -q.d : q.d }));
  return n.poses.filter((q, i) => q.d !== pieces[i].d).length >= 3 && !gagne(n, n.poses) ? n : null;
}
/** Toutes les façons de changer la pièce i (la tourner, la déplacer). */
function changements(n, poses, i) {
  const s = [];
  for (const [x, y] of B.casesLibres(n)) if (!poses.some((p, j) => j !== i && p.x === x && p.y === y)) for (const d of [1, -1])
    if (x !== poses[i].x || y !== poses[i].y || d !== poses[i].d) s.push(poses.map((p, j) => (j === i ? { ...p, x, y, d } : p)));
  return s;
}
/** Répare la machine : 1 ou 2 pièces déréglées ; au plus 2 réparations possibles avec une pièce, 4 avec deux, aucune plus courte. */
function deregler(n, pieces, combien, r) {
  const libres = B.casesLibres(n), poses = pieces.map((p) => ({ ...p }));
  for (const i of r.melange([...pieces.keys()]).slice(0, combien)) {
    if (r() < .4) { poses[i].d *= -1; continue; }
    const [x, y] = r.choix(libres);
    if (poses.some((p) => p.x === x && p.y === y)) return null;
    Object.assign(poses[i], { x, y });
  }
  if (gagne(n, poses)) return null;
  const un = poses.flatMap((_, i) => changements(n, poses, i)).filter((p) => gagne(n, p)).length;
  if (combien === 1 ? un < 1 || un > 2 : un) return null;
  if (combien === 2) {
    let deux = 0;
    for (let i = 0; i < poses.length; i++) for (let j = i + 1; j < poses.length; j++) for (const p of changements(n, poses, i)) for (const q of changements(n, p, j)) if (gagne(n, q) && ++deux > 4) return null;
    if (!deux) return null;
  }
  return Object.assign(n, { repare: combien, poses });
}

function essai(spec, num, r) {
  const brut = construire(spec, r);
  if (!brut) return null;
  const { niveau: n, pieces } = brut, fin = B.simuler(n, pieces).etapes.at(-1).billes, couleurs = B.COULEURS.filter((c) => n[c]);
  if (new Set(fin.map((b) => b.x)).size < fin.length) return null;
  couleurs.forEach((c, i) => (n[c].arrivee = fin[i].x));
  if (!gagne(n, pieces)) return null;
  if (pieces.some((_, i) => gagne(n, pieces.filter((_, j) => j !== i)))) return null;          // chaque pièce sert
  if (variantes(n).some(([, m]) => gagne(m, pieces)) || !volClair(n, pieces)) return null;       // chaque élément aussi
  if (spec.mur && Object.entries(n.fixes).some(([c, v]) => "Cc".includes(v) && +c.split(",")[1] >= n.h / 2)) return null;   // on voit la bille tomber devant le mur
  if (spec.chaine && maillons(n, pieces) < spec.chaine) return null;
  if (n.choix && gagne({ ...n, ordre: PERMUTATIONS[0] }, pieces)) return null;
  // une bille au plus trouve son trou toute seule ; aucune dans un défi
  const seules = Object.values(B.simuler(n, []).raisons).filter((x) => x === "ok").length;
  if (seules > (spec.sorte === "defi" ? 0 : 1)) return null;
  const reparer = spec.sorte === "reparer" || spec.fiches.includes("reparer");
  n.solution = pieces;
  if (spec.sorte === "pose" || reparer) {
    // quelques blocs pour l'habiller et fermer les raccourcis
    const vus = new Set(B.simuler(n, pieces).etapes.flatMap((e) => e.billes).map((b) => B.cle(b.x, b.y)));
    for (const [x, y] of r.melange(B.casesLibres(n)).slice(0, r.entier(3, 6))) { const c = B.cle(x, y); if (y > 0 && !vus.has(c) && !pieces.some((p) => B.cle(p.x, p.y) === c)) { n.fixes[c] = "#"; if (!gagne(n, pieces)) delete n.fixes[c]; } }
    n.stock = {};
    if (!(reparer ? deregler(n, pieces, spec.fiches.length || num % 20 === 4 || num < 340 ? 1 : 2, r) : tourner(n, pieces, r))) return null;
    return controler(n, num).length ? null : n;
  }
  n.stock = {};
  for (const p of pieces) n.stock[p.type] = (n.stock[p.type] || 0) + 1;
  if (!affiner(n, pieces, spec.maxSol, r) || Object.values(B.simuler(n, []).raisons).filter((x) => x === "ok").length > (spec.sorte === "defi" ? 0 : 1)) return null;
  const c = R.chanceSansReflechir(n, LIMITE);
  if (c.coupe || c.chance < spec.chance[0] || c.chance > spec.chance[1] || !toutSert(n) || controler(n, num).length) return null;
  return Object.assign(n, { mesure: { chance: +c.chance.toFixed(3), maillons: maillons(n, pieces) } });
}

/** Le niveau tel qu'il est écrit dans gen/. */
function sortie(n, spec) {
  const v = { nom: n.repare === 2 ? "Deux réparations" : spec.nom || "", l: n.l, h: n.h, fixes: n.fixes };
  for (const c of B.COULEURS) if (n[c]) v[c] = n[c];
  for (const c of ["plomb", "choix", "ordre"]) if (n[c]) v[c] = n[c];
  v.stock = n.stock;
  for (const c of ["poses", "repare"]) if (n[c]) v[c] = n[c];
  return { ...v, solution: n.solution, fiches: spec.fiches, classe: spec.classe, ...(spec.chrono && { chrono: spec.chrono }), mesure: { ...n.mesure, mecanismes: spec.mecanismes } };
}

/** Cherche le niveau num. Graine par numéro : reproductible. Un mélange qui ne donne rien après PATIENCE essais perd son dernier mécanisme. */
const PATIENCE = 300000;
/** Les niveaux de la maquette validée, à leur numéro (faciles aux arrivées, durs un peu plus loin), et le 242, ajusté le 30/12
 *  (deux blocs de plus : sans eux, le nouveau saut du tremplin rendait sa porte inutile). */
const MAQUETTE = require("./maquette-201-400.json");
function trouver(num, spec) {
  if (MAQUETTE[num]) return { niveau: MAQUETTE[num], essais: 0 };
  for (let t = 0; ; t++) {
    const garder = Math.max(1, spec.mecanismes.length - Math.floor(t / PATIENCE));
    const s = { ...spec, mecanismes: spec.mecanismes.slice(0, garder) }, n = essai(s, num, G.hasard(num * 1000003 + t));
    if (n) return { niveau: sortie(n, s), essais: t + 1 };
  }
}

module.exports = { DE, A, ARRIVEES, CHRONO, PERMUTATIONS, SORTES, sorte, plan, essai, sortie, trouver, variantes, changements };
