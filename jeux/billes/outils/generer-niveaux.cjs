// Génère les niveaux du jeu (1 à 500) d'après un plan fixe : chaque numéro a sa recette (taille, billes, pièces,
// éléments, nombre de solutions permis), tirée avec une graine qui ne dépend que du numéro. Chaque niveau trouvé
// est écrit dans outils/gen/NNN.json : on peut arrêter et relancer, les niveaux déjà faits sont gardés.
//
//   node outils/generer-niveaux.cjs plan                 affiche le plan (classe, taille, éléments) sans rien chercher
//   node outils/generer-niveaux.cjs chercher [de] [a]     cherche les niveaux manquants (en lancer plusieurs en parallèle ;
//                                                        effacer les gen/*.verrou laissés par un chercheur arrêté)
//   node outils/generer-niveaux.cjs portes               soude une 2e case à certaines portes des niveaux déjà trouvés
//   node outils/generer-niveaux.cjs assembler            écrit niveaux.js à partir des niveaux trouvés
const fs = require("fs"), path = require("path");
const B = require("../moteur.js"), G = require("./generateur.cjs");
const ANCIENS = require("./anciens-niveaux.cjs");
const DOSSIER = process.env.GEN_DOSSIER || path.join(__dirname, "gen");
const TOTAL = 100;   // Sébastien (16/12) : les 100 premiers niveaux pour commencer ; le plan va jusqu’à 500

// Arrivée des éléments (fiche « Nouveau ! » au niveau indiqué)
const ARRIVEE = { visse: 6, bouton: 8, bascule: 14, porte: 24, tapis: 36, tuyau: 48, tremplin: 60, verte: 72 };

/** Classe de chaque niveau à partir du 20 : f(acile), m(oyen), d(ifficile), mélangées au hasard, jamais deux
 *  difficiles de suite, toujours un facile juste après un difficile. g : grand plateau, x : maxi plateau. */
function classes() {
  const r = G.hasard(20261216), c = {};
  let avant = "f";
  for (let n = 20; n <= 500; n++) {
    let k;
    if (n % 40 === 30 && n >= 70) k = "x";                       // maxi plateau, rare
    else if (n % 10 === 5 && n >= 25 && n !== 25) k = "g";       // grand plateau, régulier
    else if (avant === "d") k = "f";
    else { const t = r(); k = t < .45 ? "f" : t < .85 ? "m" : "d"; }
    c[n] = avant = k;
  }
  // un niveau sur dix est un défi (29, 39… 99) : plus de pièces, très peu de solutions (Sébastien, 17/12).
  // Posé après coup : le tirage des autres classes ne change pas.
  for (let n = 29; n <= 500; n += 10) c[n] = "defi";
  return c;
}
const CLASSES = classes();

/** La recette du niveau n : un niveau écrit à la main, ou une spec pour le générateur. */
function recette(n) {
  if (ANCIENS[n]) return { fixe: ANCIENS[n] };
  const r = G.hasard(n * 7919 + 17);
  const deja = (e) => n >= ARRIVEE[e];
  const recent = (e) => n > ARRIVEE[e] && n <= ARRIVEE[e] + 6;     // juste après l'arrivée : on le retrouve souvent
  if (n < 20) {
    const S = {
      4: { l: 5, h: 5, billes: 1, types: ["rampe", "rampe"], maxSol: 3 },
      5: { l: 5, h: 6, billes: 1, types: ["rampe", "rampe"], maxSol: 2, blocs: [1, 2] },
      6: { l: 5, h: 6, billes: 1, types: ["rampe", "rampe"], maxSol: 2, elements: ["visse"], fiches: ["fixe"] },
      7: { l: 5, h: 6, billes: 1, types: ["rampe", "rampe", "rampe"], maxSol: 4, elements: ["visse"] },
      8: { l: 5, h: 6, billes: 1, types: ["rampe", "rampe"], maxSol: 3, elements: ["bouton"], fiches: ["bouton"] },
      9: { l: 6, h: 6, billes: 1, types: ["rampe", "rampe", "rampe"], maxSol: 3 },
      10: { l: 6, h: 6, billes: 1, types: ["rampe", "rampe", "rampe"], maxSol: 1, elements: ["visse"], nom: "Défi" },
      13: { l: 5, h: 6, billes: 2, types: ["rampe", "rampe"], maxSol: 3 },
      16: { l: 5, h: 6, billes: 2, types: ["rampe", "bascule"], maxSol: 3 },
      18: { l: 6, h: 6, billes: 2, types: ["rampe", "rampe", "rampe"], maxSol: 3, elements: ["bouton"] },
      19: { l: 6, h: 6, billes: 2, types: ["rampe", "rampe", "bascule"], maxSol: 1, nom: "Défi" },
    }[n];
    return { ...S, blocs: S.blocs || [0, 2], classe: "debut" };
  }
  const k = CLASSES[n];
  if (k === "defi") {
    // 5 pièces et 2 billes (au plus 2 solutions), ou, une fois la verte arrivée, 4 pièces et 3 billes (solution unique)
    const trois = deja("verte") && r() < .5;
    const types = Array(trois ? 4 : 5).fill("rampe");     // pas de bascule : vérifier qu'elle sert prend des minutes
    const possibles = ["visse", "bouton", "porte", "tapis"].filter(deja);
    const elements = r.melange(possibles.slice()).slice(0, r.entier(0, 1));
    return { l: 6, h: trois ? 7 : r.choix([6, 7]), billes: trois ? 3 : 2, types, maxSol: trois ? 1 : 2, elements, blocs: [1, 3],
      classe: "defi", nom: "Défi", limite: 2e6, seule: 0 };
  }
  // taille
  let l, h;
  if (k === "g") [l, h] = [7, 9];
  else if (k === "x") [l, h] = [8, 11];
  else [l, h] = r.choix([[5, 6], [6, 6], [6, 7], [5, 7], [6, 6]]);
  // billes : 2, parfois 3 une fois la verte arrivée (plus souvent sur les grands plateaux)
  const p3 = !deja("verte") ? 0 : k === "x" ? .7 : k === "g" ? .45 : l === 5 ? 0 : .12;
  const billes = r() < p3 || recent("verte") && l > 5 ? 3 : 2;
  // pièces : jamais moins de 3 à partir du 20
  const nb = k === "f" ? 3 : k === "m" ? r.choix([3, 4]) : 4;
  const maxSol = { f: n < 150 ? 6 : 4, m: nb === 3 ? 2 : 4, d: 1, g: 12, x: 20 }[k];   // grands plateaux : plus longs, pas plus durs
  const types = Array(nb).fill("rampe");
  const grand = k === "g" || k === "x";       // grands plateaux : plus longs, pas plus durs (rampes surtout, un élément)
  if (deja("bascule") && !grand && r() < (recent("bascule") ? .7 : .3)) types[0] = "bascule";
  if (deja("tremplin") && r() < (recent("tremplin") ? .8 : .25)) types[nb - 1] = "tremplin";
  // éléments fixes : 0 à 2, avec le dernier arrivé plus souvent
  const possibles = ["visse", "bouton", "porte", "tapis", "tuyau"].filter(deja);
  const elements = [];
  for (const e of possibles) if (recent(e) && !(grand && elements.length)) elements.push(e);
  for (const e of r.melange(possibles.slice())) if (elements.length < (grand ? 1 : r.entier(0, 2)) && !elements.includes(e)) elements.push(e);
  return { l, h, billes, types, maxSol, elements, blocs: k === "x" ? [1, 3] : [0, 2], classe: k };
}

/** Pose les éléments fixes de la spec (porte, tapis, tuyau, rampe vissée, bouton). */
function ajouter(spec) {
  return (f, r, prendre) => {
    const { l, h } = spec;
    for (const e of spec.elements || []) {
      if (e === "visse") { const c = prendre(([, y]) => y > 0 && y < h - 1); if (!c) return false; f[B.cle(...c)] = r.choix(["D", "G"]); }
      if (e === "porte") { const c = prendre(([, y]) => y > 0 && y < h - 1); if (!c) return false; f[B.cle(...c)] = r.choix("rbv".slice(0, spec.billes).split("")); }
      if (e === "tapis") {
        const d = r.choix(["<", ">"]), lg = r.entier(2, l > 6 ? 3 : 2), y = r.entier(1, h - 3), x0 = r.entier(0, l - lg);
        for (let x = x0; x < x0 + lg; x++) { if (f[B.cle(x, y)]) return false; f[B.cle(x, y)] = d; prendre(([a, b]) => a === x && b === y); }
      }
      if (e === "tuyau") {
        const ent = prendre(([, y]) => y >= 1 && y <= Math.min(3, h - 4));
        const s = ent && prendre(([x, y]) => y > ent[1] && y <= h - 2 && Math.abs(x - ent[0]) >= 2);
        if (!ent || !s) return false;
        f[B.cle(...ent)] = "E1"; f[B.cle(...s)] = "S1";
        for (const c of B.tuyaux({ fixes: f }).corps) if (f[c]) return false;
      }
      // le bouton est posé par le générateur (spec.bouton)
    }
  };
}

/** Une case où passe une bille pendant la solution ? */
function touche(niveau, solution, filtre) {
  return B.simuler(niveau, solution).etapes.some((e) => e.billes.some((b) => filtre(niveau.fixes[B.cle(b.x, b.y)] || "")));
}

const sans = (n, filtre) => ({ ...n, fixes: Object.fromEntries(Object.entries(n.fixes).filter(([, v]) => !filtre(v))) });

/** Un essai de construction pour la recette ; → niveau ou null. */
function essai(spec, r) {
  const g = {
    l: spec.l, h: spec.h, billes: spec.billes, pieces: spec.types.length, types: spec.types, blocs: spec.blocs,
    bouton: (spec.elements || []).includes("bouton"), ajouter: ajouter(spec), limite: 1,
  };
  const brut = G.construire(g, r);
  if (!brut) return null;
  const n = G.affiner(brut.niveau, brut.pieces, { maxSol: spec.maxSol, limite: spec.limite || 4e5, tours: spec.classe === "defi" ? 40 : 30 }, r);
  if (!n) return null;
  const lim = spec.limite || 4e5;
  if (B.simuler(n, []).gagne) return null;
  // à deux billes ou plus, au plus une tombe seule dans son trou
  const vide = B.simuler(n, []);
  if (spec.billes > 1 && Object.values(vide.raisons).filter((x) => x === "ok").length > (spec.seule ?? 1)) return null;   // défi : aucune
  if (n.stock.bascule && B.resoudreVite(n, { ...n.stock, bascule: 0, rampe: (n.stock.rampe || 0) + n.stock.bascule }, lim).solutions.length) return null;
  if (n.stock.tremplin && B.resoudreVite(n, { ...n.stock, tremplin: 0, rampe: (n.stock.rampe || 0) + n.stock.tremplin }, lim).solutions.length) return null;
  const bt = Object.keys(n.fixes).find((c) => n.fixes[c] === "O");
  if (bt && B.resoudreVite(sans(n, (v) => v === "O"), n.stock, lim).solutions.length) return null;
  // chaque élément posé sert : une bille y passe pendant la solution
  for (const e of spec.elements || []) {
    const filtre = { visse: (v) => v === "D" || v === "G", porte: (v) => "rbv".includes(v) && v !== "", tapis: (v) => v === "<" || v === ">", tuyau: (v) => v === "E1", bouton: (v) => v === "O" }[e];
    if (!touche(n, n.solution, filtre)) return null;
  }
  return n;
}

/** Une porte sur trois environ (à partir du 20) devient une porte de deux cases : on soude une case voisine,
 *  si le niveau reste bon (solution, aucune pièce inutile, bouton nécessaire). Graine propre au niveau. → niveau */
function doublerPorte(n, num) {
  const t = Object.keys(n.fixes).find((c) => n.fixes[c] === "T");
  if (!t || num < 20 || Object.values(n.fixes).filter((v) => v === "T").length > 1) return n;
  const r = G.hasard(num * 31 + 7);
  if (r() > .4) return n;
  const [x, y] = t.split(",").map(Number), { corps } = B.tuyaux(n);
  for (const [dx, dy] of r.melange([[1, 0], [-1, 0], [0, 1], [0, -1]])) {
    const a = x + dx, b = y + dy, c = B.cle(a, b);
    if (a < 0 || a >= n.l || b < 1 || b >= n.h || n.fixes[c] || corps.has(c) || n.solution.some((p) => p.x === a && p.y === b)) continue;
    const n2 = { ...n, fixes: { ...n.fixes, [c]: "T" } };
    if (!B.simuler(n2, n2.solution).gagne || B.simuler(n2, []).gagne) continue;
    const k = n2.solution.length;
    if (B.resoudreVite(n2, n2.stock, 4e5, 1, k - 1).solutions.length) continue;
    if (B.resoudreVite(sans(n2, (v) => v === "O"), n2.stock, 4e5, 1).solutions.length) continue;
    return n2;
  }
  return n;
}

function fichesDe(n, niveau) {
  const f = [];
  if (n === ARRIVEE.porte) f.push("porte");
  if (n === ARRIVEE.tapis) f.push("tapis");
  if (n === ARRIVEE.tuyau) f.push("tuyau");
  if (n === ARRIVEE.tremplin) f.push("tremplin");
  if (n === ARRIVEE.verte) f.push("verte");
  return f;
}

function fichier(n) { return path.join(DOSSIER, String(n).padStart(3, "0") + ".json"); }

function chercher(de, a) {
  fs.mkdirSync(DOSSIER, { recursive: true });
  // plusieurs chercheurs en parallèle : chacun prend le prochain niveau libre (fichier .verrou)
  for (let n = de; n <= a; n++) {
    if (fs.existsSync(fichier(n))) continue;
    try { fs.closeSync(fs.openSync(fichier(n) + ".verrou", "wx")); } catch (e) { continue; }
    const spec = recette(n);
    if (spec.fixe) { fs.writeFileSync(fichier(n), JSON.stringify(spec.fixe)); fs.rmSync(fichier(n) + ".verrou", { force: true }); continue; }
    const t0 = Date.now();
    let niveau = null, tentative = +(process.env.DEBUT_ESSAI || 0);
    for (; !niveau; tentative++) {
      const r = G.hasard(n * 100003 + tentative);
      // après beaucoup d'échecs, la recette s'assouplit un peu (un élément de moins, un peu plus de solutions)
      // puis, s'il le faut, la bascule redevient une rampe quand il y a déjà un tremplin
      let s = tentative > 400 ? { ...spec, elements: (spec.elements || []).slice(0, 1), maxSol: spec.maxSol + (spec.classe === "defi" ? 0 : 1) } : spec;
      // défi : après 120 essais, la bascule redevient une rampe et l'élément disparaît (sinon trop long à trouver)
      if (tentative > 120 && s.classe === "defi") s = { ...s, types: s.types.map(() => "rampe"), elements: [] };
      if (tentative > 150 && s.types.includes("tremplin") && s.types.includes("bascule")) s = { ...s, types: s.types.map((t) => (t === "bascule" ? "rampe" : t)) };
      niveau = essai(s, r);
    }
    niveau = doublerPorte(niveau, n);
    const sortie = { nom: spec.nom || "", l: niveau.l, h: niveau.h, fixes: niveau.fixes };
    for (const c of B.COULEURS) if (niveau[c]) sortie[c] = niveau[c];
    Object.assign(sortie, { stock: niveau.stock, solution: niveau.solution, fiches: spec.fiches || fichesDe(n), classe: spec.classe, mesure: niveau.mesure });
    fs.writeFileSync(fichier(n), JSON.stringify(sortie));
    fs.rmSync(fichier(n) + ".verrou", { force: true });
    console.log(`${n} ${spec.classe} ${niveau.l}×${niveau.h} ${spec.types.join("+")} [${(spec.elements || []).join(",")}] ${tentative} essais ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
}

/** Applique doublerPorte aux niveaux déjà trouvés (gen/), sans les chercher de nouveau. */
function portes() {
  for (let n = 1; n <= TOTAL; n++) {
    if (!fs.existsSync(fichier(n))) continue;
    const v = JSON.parse(fs.readFileSync(fichier(n), "utf8"));
    const w = doublerPorte(v, n);
    if (w !== v) { fs.writeFileSync(fichier(n), JSON.stringify(w)); console.log(n, "porte de deux cases"); }
  }
}

function plan() {
  for (let n = 1; n <= TOTAL; n++) {
    const s = recette(n);
    console.log(n, s.fixe ? `écrit à la main « ${s.fixe.nom} »` : `${s.classe} ${s.l}×${s.h} ${s.billes} bille(s) ${s.types.join("+")} [${(s.elements || []).join(",")}] ≤${s.maxSol} sol.`);
  }
}

function assembler() {
  const tous = [];
  for (let n = 1; n <= TOTAL; n++) {
    if (!fs.existsSync(fichier(n))) { console.error("manque le niveau", n); process.exit(1); }
    const v = JSON.parse(fs.readFileSync(fichier(n), "utf8"));
    delete v.mesure;
    tous.push(v);
  }
  const corps = tous.map((v) => "    " + JSON.stringify(v)).join(",\n");
  fs.writeFileSync(path.join(__dirname, "..", "niveaux.js"),
    `// Les ${TOTAL} niveaux du jeu, écrits par outils/generer-niveaux.cjs (ne pas modifier à la main : changer le plan\n` +
    `// ou outils/anciens-niveaux.cjs, puis relancer). Format : voir moteur.js. \`solution\` sert aux indices et à la\n` +
    `// vérification ; \`fiches\` sont les cartes « Nouveau ! » montrées avant le niveau ; \`classe\` : debut, f, m, d, g, x.\n` +
    `(function (racine) {\n  "use strict";\n  const NIVEAUX = [\n${corps}\n  ];\n` +
    `  if (typeof module === "object" && module.exports) module.exports = NIVEAUX; else racine.NIVEAUX = NIVEAUX;\n})(typeof window === "object" ? window : globalThis);\n`);
  console.log(`niveaux.js : ${tous.length} niveaux`);
}

module.exports = { recette, CLASSES, ARRIVEE, _essai: (s, r) => essai(s, r) };
if (require.main === module) {
  const [, , quoi = "plan", de = "1", a = String(TOTAL)] = process.argv;
  if (quoi === "plan") plan();
  else if (quoi === "chercher") chercher(+de, +a);
  else if (quoi === "assembler") assembler();
  else if (quoi === "portes") portes();
}
