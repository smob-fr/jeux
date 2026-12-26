// Niveaux 101 à 200 et défis d'avant le 100 (maquette « niveaux durs », validée par Sébastien le 26/12) : les nouvelles
// pièces partout, mélangées, et une vraie difficulté mesurée par la réflexion demandée (recherche.cjs), pas par le nombre
// de solutions. Appelé par generer-niveaux.cjs.
const B = require("../moteur.js"), G = require("./generateur.cjs"), R = require("./recherche.cjs");

// Mécanismes. Posés avant la construction : W portillon, tapis, tuyau, visse, I inverseur (et son tapis). Posés ensuite, sur le
// trajet des billes : A aiguillage, U porte à un seul passage, K bouton et porte à deux cadenas, O bouton et porte violette,
// P bouton et porte orange, mur / ouvrir / deuxmurs (murs de portes).
const AVANT = { W: "portillon", tapis: "tapis", tuyau: "tuyau", visse: "visse", I: "inverseur" };
const NOUVELLES = ["A", "K", "U", "W"];
const MURS = ["mur", "ouvrir", "deuxmurs"];

/** Défis d'avant le 100 : mêmes numéros qu'avant, avec les éléments déjà appris à ce niveau. */
const DEFIS = {
  21: ["O"], 28: ["O visse"], 37: ["O tapis"], 44: ["O tapis", "O visse"], 52: ["O tuyau"], 61: ["O mur"], 69: ["ouvrir tapis"],
  76: ["ouvrir tuyau", "ouvrir tapis"], 84: ["ouvrir tapis", "ouvrir visse"], 92: ["O P", "deuxmurs"], 100: ["O I", "ouvrir I"],
};
/** Après le 100 : un niveau difficile tous les 5 ; un sur deux est un défi (trois mécanismes, une seule solution). */
const DIFFICILES = {
  105: ["A K"], 115: ["W U"], 125: ["W K"], 135: ["A W"], 145: ["U K"], 155: ["W mur U", "W mur"], 165: ["A U"], 175: ["W U tapis", "W U"],
  185: ["W ouvrir U", "W ouvrir"], 195: ["W K tapis", "W K"],
};
const GRANDS_DEFIS = {
  110: ["A K U", "A U O"], 120: ["A W O", "A W U"], 130: ["W U O"], 140: ["W K U", "W K I"], 150: ["A W K"], 160: ["W U ouvrir", "W U O"], 170: ["W K P", "A U P"],
  180: ["A U O"], 190: ["W K I", "W U I"], 200: ["U K I", "W U P"],
};
const GRANDS = [107, 112, 118, 126, 133, 143, 148, 158, 167, 173, 182, 193], MAXI = [124, 146, 168, 188];
/** « Tout est déjà posé » : niveaux de la 0.9.0, gardés. */
const POSES = [127, 139, 151, 163, 187, 199];
/** Combinaisons des autres niveaux, à tour de rôle : deux nouvelles pièces, ou une seule avec un autre élément. */
const DEUX = ["W U", "A K", "W K", "A U", "A W", "U K", "W U tapis", "A U visse", "W K visse"];
const UNE = ["W tapis", "U O", "A tapis", "W mur", "K visse", "U tuyau", "W O", "A visse", "K tapis", "U mur", "W tuyau", "A O", "U tapis", "W visse"];
const VASTES = ["U tuyau", "W tapis", "A", "K tapis", "W tuyau", "U O", "W visse", "K", "U tapis", "W O", "A visse", "U visse"];

/** Le portillon arrive au 111, la porte à un seul passage au 106, les deux cadenas au 103. */
const connu = (n) => (combinaison) => !((n < 111 && combinaison.includes("W")) || (n < 106 && combinaison.includes("U")) || (n < 103 && combinaison.includes("K")));

/** Recettes des niveaux de ce fichier : { numéro: { classe, combinaisons, chance: [min, max], maxSol, … } }. */
function plan(reserves) {
  const p = {};
  for (const [n, c] of Object.entries(DEFIS)) p[n] = { classe: "defi", combinaisons: c, chance: [0, n < 50 ? .15 : .06], maxSol: 2, trois: n >= 76, nom: "Défi" };
  for (const [n, c] of Object.entries(DIFFICILES)) p[n] = { classe: "d", combinaisons: c, chance: [0, .06], maxSol: 3 };
  for (const [n, c] of Object.entries(GRANDS_DEFIS)) p[n] = { classe: "defi", combinaisons: c, chance: [0, .02], maxSol: 1, trois: true, nom: "Défi" };
  const tour = (liste, i, n) => { const l = liste.filter(connu(n)); return [l[i % l.length], l[(i + 1) % l.length], l[(i + 2) % l.length]]; };
  GRANDS.forEach((n, i) => (p[n] = { classe: "g", combinaisons: tour(VASTES, i, n), chance: [.02, .5], maxSol: 6 }));
  MAXI.forEach((n, i) => (p[n] = { classe: "x", combinaisons: tour(VASTES, i * 3 + 1, n), chance: [.02, .6], maxSol: 12 }));
  let deux = 0, une = 0;
  for (let n = 102; n < 200; n++) {
    if (p[n] || reserves.has(n) || POSES.includes(n)) continue;
    const souffler = n % 5 === 1;                    // juste après un niveau difficile
    const melange = souffler ? n % 15 === 1 : n % 3 !== 0;
    p[n] = { classe: souffler ? "f" : "m", combinaisons: melange ? tour(DEUX, deux++, n) : tour(UNE, une++, n), chance: souffler ? [.25, .75] : [.02, .34], maxSol: souffler ? 4 : 3 };
  }
  return p;
}

/** Taille, billes et pièces d'un essai. */
function tirer(spec, n, meca, r) {
  const dur = spec.classe === "d" || spec.classe === "defi", vaste = spec.classe === "g" || spec.classe === "x";
  const murs = meca.some((m) => MURS.includes(m));
  let billes = n < 73 ? 2 : spec.trois ? 3 : vaste ? r.choix([2, 3]) : dur ? r.choix([2, 3, 3]) : r.choix([2, 2, 3]);
  if (meca.includes("deuxmurs")) billes = 3;
  const [l, h] = spec.classe === "x" ? [8, 11] : spec.classe === "g" ? [7, 9]
    : murs || meca.length > 2 ? r.choix(billes === 3 ? [[6, 8], [6, 7], [7, 8]] : [[6, 7], [6, 8]]) : r.choix(billes === 3 ? [[6, 7], [6, 7], [6, 8]] : [[5, 7], [6, 6], [6, 7]]);
  const nb = dur || vaste ? 4 : spec.classe === "f" ? 3 : r.choix([3, 4]);
  const types = Array(nb).fill("rampe");
  if (n >= 60 && r() < .5) types[0] = "tremplin";
  if (n >= 78 && r() < .2) types[1] = "verre";
  if ((n < 60 && r() < .7) || (!meca.includes("A") && r() < .15)) types[2] = "bascule";
  if (new Set(types).size > 3) types[2] = "rampe";    // trois sortes de pièces au plus : la réserve tient sur la largeur
  if (meca.includes("A")) types.push("bascule");     // elle devient l'aiguillage
  return { l, h, billes, types, blocs: spec.classe === "x" ? [1, 4] : [0, 3] };
}

const occupees = (n, pieces) => { const { corps } = B.tuyaux(n); return (k) => n.fixes[k] || corps.has(k) || pieces.some((p) => B.cle(p.x, p.y) === k); };
/** Les cases où passe chaque bille, dans l'ordre (sans la première ni la dernière ligne). */
function trajets(n, pieces) {
  const et = B.simuler(n, pieces).etapes;
  return B.COULEURS.filter((c) => n[c]).map((_, i) => [...new Set(et.map((e) => e.billes[i]).filter((b) => b.y >= 1 && b.y < n.h - 1).map((b) => B.cle(b.x, b.y)))]);
}

/** Pose un mécanisme sur le trajet des billes. → true si c'est fait. */
function poser(n, pieces, m, r, murer) {
  if (MURS.includes(m)) return murer(n, pieces, m, r);
  const f = n.fixes, vus = trajets(n, pieces), prise = occupees(n, pieces), libre = (k) => !prise(k), nb = vus.length;
  if (m === "A") {
    const p = pieces.find((q) => q.type === "bascule"), k = p && B.cle(p.x, p.y);
    if (!p || vus.filter((v) => v.includes(k)).length < 2) return false;
    pieces.splice(pieces.indexOf(p), 1); f[k] = p.d === 1 ? "A" : "a";
    n.stock = { ...n.stock }; if (!--n.stock.bascule) delete n.stock.bascule;
    return true;
  }
  if (m === "U") {                                   // sur le trajet d'une seule bille, jamais la première
    const i = r.entier(1, nb - 1), k = r.choix(vus[i].filter((q) => libre(q) && vus.filter((v) => v.includes(q)).length === 1));
    if (k) f[k] = "U";
    return !!k;
  }
  if (m === "O" || m === "P") {                      // une bille ouvre le passage d'une suivante
    const i = r.entier(0, nb - 2), j = r.entier(i + 1, nb - 1), b = r.choix(vus[i].filter(libre));
    const t = r.choix(vus[j].filter((q) => libre(q) && q !== b && !vus.slice(0, i + 1).some((v) => v.includes(q))));
    if (!b || !t) return false;
    f[b] = m; f[t] = m === "O" ? "T" : "Q"; return true;
  }
  if (m === "K") {                                   // la deuxième bille passée sur le bouton (j) ouvre la porte
    const choix = [];
    for (const k of new Set(vus.flat())) {
      const j = vus.map((v, i) => (v.includes(k) ? i : -1)).filter((i) => i >= 0)[1];
      if (j === undefined || !libre(k)) continue;
      for (let i = j; i < nb; i++) for (const t of vus[i])
        if (t !== k && libre(t) && !vus.slice(0, j).some((v) => v.includes(t)) && !(i === j && vus[i].indexOf(t) < vus[i].indexOf(k))) choix.push([k, t]);
    }
    if (!choix.length) return false;
    const [k, t] = r.choix(choix); f[k] = "K"; f[t] = "T"; return true;
  }
  return false;
}

const cleSolution = (s) => s.map((p) => B.cle(p.x, p.y) + p.type + p.d).sort().join(" ");
/** Ajoute des blocs sur le trajet des solutions indésirables jusqu'à ce qu'il n'en reste que `maxSol`, toutes avec
 *  toutes les pièces. → niveau ou null. */
function affiner(n, solution, maxSol, r) {
  const k = solution.length;
  const passe = (m, p) => new Set(B.simuler(m, p).etapes.flatMap((e) => e.billes).filter((b) => b.y >= 0 && b.y < m.h).map((b) => B.cle(b.x, b.y)));
  for (let t = 0; t < 14; t++) {
    let rech = R.chercher(n, n.stock, { max: k - 1, maxSol: 30, limite: 4e5 }), genantes = rech.solutions;
    if (rech.coupe && !genantes.length) return null;
    if (!genantes.length) {
      rech = R.chercher(n, n.stock, { maxSol: 60, limite: 1e6 });
      if (!rech.coupe && rech.solutions.length <= maxSol) return rech.solutions.length ? n : null;
      genantes = rech.solutions.filter((s) => cleSolution(s) !== cleSolution(solution));
      if (!genantes.length) return null;
    }
    const garder = passe(n, solution), prise = occupees(n, solution);
    for (const p of solution) if (p.type === "tremplin") for (const d of [1, 2]) garder.add(B.cle(p.x + d * p.d, p.y - 1));
    const compte = {};
    for (const s of genantes) for (const c of new Set([...passe(n, s), ...s.map((p) => B.cle(p.x + p.d, p.y))])) {
      const [x, y] = c.split(",").map(Number);
      if (x >= 0 && x < n.l && y >= 1 && y < n.h && !garder.has(c) && !prise(c)) compte[c] = (compte[c] || 0) + 1;
    }
    const meilleures = Object.entries(compte).sort((a, b) => b[1] - a[1]).slice(0, 3);
    if (!meilleures.length) return null;
    const essai = { ...n, fixes: { ...n.fixes, [r.choix(meilleures)[0]]: "#" } };
    if (B.simuler(essai, solution).gagne) n = essai;
  }
  return null;
}

/** Chaque mécanisme et chaque sorte de pièce est indispensable, et sert comme il le doit. */
function toutSert(n) {
  const gagne = (fixes, stock = n.stock) => { const s = R.chercher({ ...n, fixes }, stock, { maxSol: 1 }); return s.solutions.length > 0 || s.coupe; };
  const avec = (c, v) => { const f = { ...n.fixes }; if (v) f[c] = v; else delete f[c]; return f; };
  const touchees = new Set(B.simuler(n, n.solution).etapes.flatMap((e) => e.billes).map((b) => B.cle(b.x, b.y)));
  for (const [c, v] of Object.entries(n.fixes)) {
    if ("OKPI".includes(v) && gagne(avec(c, null))) return false;
    if ("rbvTQU".includes(v) && gagne(avec(c, "#"))) return false;
    if ("WM".includes(v) && (gagne(avec(c, null)) || gagne(avec(c, v === "W" ? "D" : "G")))) return false;
    if ("Aa".includes(v) && (gagne(avec(c, "D")) || gagne(avec(c, "G")))) return false;
    if (/^([DG]|E\d)$/.test(v) && !touchees.has(c)) return false;
    // la fermeture de la porte à un seul passage gêne vraiment : sans porte, il y a plus de solutions
    if (v === "U" && R.chercher({ ...n, fixes: avec(c, null) }, n.stock, { maxSol: 200 }).solutions.length <= R.chercher(n, n.stock, { maxSol: 200 }).solutions.length) return false;
  }
  const tapis = Object.keys(n.fixes).filter((c) => "<>".includes(n.fixes[c]));
  if (tapis.length && !tapis.some((c) => touchees.has(c))) return false;
  return ["bascule", "tremplin", "verre"].every((t) => !n.stock[t] || !gagne(n.fixes, { ...n.stock, [t]: 0, rampe: (n.stock.rampe || 0) + n.stock[t] }));
}

/** Nombre de billes qui ont besoin de ce qu'une bille d'avant a fait. */
function maillons(n, solution) {
  const noms = B.COULEURS.filter((c) => n[c]);
  return noms.slice(1).filter((c, j) => noms.slice(0, j + 1).some((a) => { const m = { ...n }; delete m[a]; return B.simuler(m, solution).raisons[c] !== "ok"; })).length;
}

function essai(spec, num, meca, r, outils) {
  const t = tirer(spec, num, meca, r), avant = meca.filter((m) => AVANT[m]).map((m) => AVANT[m]);
  const brut = G.construire({ ...t, pieces: t.types.length, ajouter: outils.ajouter({ ...t, elements: avant }) }, r);
  if (!brut) return null;
  const { niveau: n, pieces } = brut;
  for (const m of meca) if (!AVANT[m] && !poser(n, pieces, m, r, outils.murer)) return null;
  if (!B.simuler(n, pieces).gagne) return null;
  const dur = spec.classe === "d" || spec.classe === "defi", lies = maillons(n, pieces);
  if (lies < (spec.classe === "defi" && n.verte ? 2 : dur || spec.classe === "m" ? 1 : 0)) return null;   // réaction en chaîne
  // contrôle rapide avant la recherche : sans le mécanisme, la solution prévue échoue
  for (const c of Object.keys(n.fixes)) if ("OKPIWMAa".includes(n.fixes[c])) { const f = { ...n.fixes }; delete f[c]; if (B.simuler({ ...n, fixes: f }, pieces).gagne) return null; }
  const fini = affiner(n, pieces, spec.maxSol, r);
  if (!fini) return null;
  fini.solution = pieces;
  const seules = Object.values(B.simuler(fini, []).raisons).filter((x) => x === "ok").length;
  if (seules > (spec.classe === "defi" ? 0 : 1)) return null;
  const c = R.chanceSansReflechir(fini);
  if (c.coupe || c.chance < spec.chance[0] || c.chance > spec.chance[1] || !toutSert(fini)) return null;
  return Object.assign(fini, { chance: +c.chance.toFixed(3) });
}

/** Essais avant de passer à la combinaison suivante de la recette. */
const PATIENCE = 400000;
/** Cherche le niveau num ; outils : { ajouter, murer } de generer-niveaux.cjs. Graine par numéro : reproductible. */
function trouver(num, spec, outils) {
  for (let t = 0; ; t++) {
    const meca = spec.combinaisons[Math.floor(t / PATIENCE) % spec.combinaisons.length].split(" ");
    const n = essai(spec, num, meca, G.hasard(num * 1000003 + t), outils);
    if (n) return { niveau: n, essais: t + 1, meca };
  }
}

module.exports = { plan, trouver, POSES, DIFFICILES, GRANDS_DEFIS, DEFIS, NOUVELLES };
