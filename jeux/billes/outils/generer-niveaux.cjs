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
const ARRIVEE = { visse: 6, bouton: 8, bascule: 14, porte: 24, tapis: 36, tuyau: 48, tremplin: 60, verte: 72,
  // nouveautés validées par Sébastien le 21/12 (maquette_variete_pieces, maquette_porte_relais ; pas de pièces en trop)
  portes2: 54, couleur: 57, relais: 62, pose: 66, verre: 78, boutons2: 86, inverseur: 94 };
/** « Tout est déjà posé » : 6 ou 7 pièces en place, on ne peut que les retourner (environ 1 niveau sur 12 dès le 66). */
const POSES = new Set([79, 91]);
const estPose = (n) => POSES.has(n) || (n > 100 && n % 12 === 7);

/** Classe de chaque niveau à partir du 20 : f(acile), m(oyen), d(ifficile), mélangées au hasard, jamais deux
 *  difficiles de suite. g : grand plateau, x : maxi plateau, defi : niveau défi.
 *  Plan validé par Sébastien le 18/12 (maquette_defis_v2) :
 *  - un défi tous les 8 niveaux dès le 20 (20, 28, 36…), décalé au suivant s'il tombe sur un niveau écrit à la main ;
 *  - grands plateaux au 30, 35, 40, 45, puis dès le 50 environ un sur 3 (numéros en 0, 3, 5, 8) ; maxi au 70, 90, 110… */
function estDefi(n) {
  if (n < 20) return false;
  if ((n - 20) % 8 === 0) return !ANCIENS[n];
  return (n - 21) % 8 === 0 && !!ANCIENS[n - 1];
}
const GRANDS = new Set([30, 35, 40, 45, 50, 53, 55, 58, 63, 65, 73, 80, 83, 85, 88, 95, 98]);   // 78 : rampe de verre
function classes() {
  const r = G.hasard(+(process.env.GRAINE || 20261224)), c = {};
  let avant = "f";
  for (let n = 20; n <= 500; n++) {
    let k;
    if (estDefi(n)) k = "defi";
    else if (estPose(n)) k = "pose";
    else if (n >= 70 && n % 20 === 10) k = "x";
    else if (n <= 100 ? GRANDS.has(n) : [0, 3, 5, 8].includes(n % 10)) k = "g";
    else if (avant === "d" || avant === "defi") k = "f";
    else { const t = r(); k = t < .45 ? "f" : t < .85 ? "m" : "d"; }
    c[n] = avant = k;
  }
  return c;
}
/** Niveaux à 3 billes (dès le 73) : environ un sur deux ou trois, et les défis dès le 84. */
const TROIS = new Set([73, 74, 77, 80, 83, 87, 89, 93, 97]);   // 94 : l'inverseur
function troisBilles(n, k, r) {
  if (n < 73) return false;
  if (k === "defi") return n >= 84;
  if (n <= 100) return TROIS.has(n);
  return r() < .4;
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
  if (k === "pose") {
    const trois = troisBilles(n, "m", r) || r() < .3;
    return { pose: true, l: 7, h: trois ? 9 : 8, billes: trois ? 3 : 2, classe: "g", blocs: [2, 5],
      types: trois ? ["rampe", "rampe", "rampe", "rampe", "bascule", "rampe", "tremplin"] : ["rampe", "rampe", "rampe", "rampe", "bascule", "rampe"] };
  }
  if (k === "defi") {
    // 5 pièces et 2 billes (au plus 2 solutions), ou, dès le 84, 4 pièces et 3 billes (solution unique)
    const trois = troisBilles(n, k, r);
    const types = Array(trois ? 4 : 5).fill("rampe");     // pas de bascule : vérifier qu'elle sert prend des minutes
    const possibles = ["visse", "bouton", "porte", "tapis"].filter(deja);
    const elements = r.melange(possibles.slice()).slice(0, r.entier(0, 1));
    return { l: 6, h: trois ? 7 : r.choix([6, 7]), billes: trois ? 3 : 2, types, maxSol: trois ? 1 : 2, elements, blocs: [1, 3],
      classe: "defi", nom: "Défi", limite: 2e6, seule: 0 };
  }
  // billes : 2, ou 3 selon le plan (troisBilles)
  const billes = troisBilles(n, k, r) ? 3 : 2;
  // taille (3 billes : jamais sur 5 de large)
  let l, h;
  if (k === "g") [l, h] = [7, 9];
  else if (k === "x") [l, h] = [8, 11];
  else [l, h] = r.choix(billes === 3 ? [[6, 6], [6, 7]] : [[5, 6], [6, 6], [6, 7], [5, 7], [6, 6]]);
  // pièces : jamais moins de 3 à partir du 20
  // 5 pièces sur les grands plateaux ont été essayées (21/12) : 10 minutes et plus par niveau, trop long ; ils gardent 4 pièces.
  // La variété du nombre de pièces vient des niveaux « tout est posé » (6 ou 7) et des défis (5).
  const nb = k === "f" ? 3 : k === "m" ? r.choix([3, 4]) : 4;
  const maxSol = { f: n < 150 ? 6 : 4, m: nb === 3 ? 2 : 4, d: 1, g: 12, x: 20 }[k];   // grands plateaux : plus longs, pas plus durs
  const types = Array(nb).fill("rampe");
  const grand = k === "g" || k === "x";
  if (n < 50) {
    if (deja("bascule") && !grand && r() < (recent("bascule") ? .7 : .3)) types[0] = "bascule";
    if (deja("tremplin") && r() < (recent("tremplin") ? .8 : .25)) types[nb - 1] = "tremplin";
  } else {
    // dès le 50 : au moins 2 sortes de pièces (Sébastien, 18/12) ; dès le 70, souvent 3 (rampe, bascule, tremplin)
    // grands plateaux : un tremplin ou une bascule, pas les deux (vérifier que chacun sert serait trop long)
    const autres = ["bascule", "tremplin"].filter(deja);
    if (grand) types[0] = deja("tremplin") ? "tremplin" : "bascule";   // bascule sur grand plateau : recherche très lente
    else if (n >= 70 && autres.length === 2 && r() < .5) { types[0] = "bascule"; types[nb - 1] = "tremplin"; }
    else types[0] = r.choix(autres);
    // nouvelles pièces : rampe de couleur (dès le 57), rampe de verre (dès le 78), souvent juste après leur arrivée
    const libre = () => types.findIndex((t, i) => t === "rampe" && i > 0);
    if (deja("couleur") && !grand && r() < (recent("couleur") ? .7 : .3) && libre() >= 0) types[libre()] = r.choix(["rampeR", "rampeB"]);
    if (deja("verre") && !grand && r() < (recent("verre") ? .7 : .3) && libre() >= 0) types[libre()] = "verre";
  }
  // éléments fixes : 0 à 2, avec le dernier arrivé plus souvent
  const possibles = ["visse", "bouton", "porte", "tapis", "tuyau", "portes2", "relais", "boutons2", "inverseur"].filter(deja)
    .filter((e) => !(grand && ["relais", "boutons2", "inverseur"].includes(e)));   // grands plateaux : recherche trop longue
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
      if (e === "portes2") {               // deux portes de deux couleurs différentes
        const coul = r.melange("rbv".slice(0, spec.billes).split("")).slice(0, 2);
        for (const k of coul) { const c = prendre(([, y]) => y > 0 && y < h - 1); if (!c) return false; f[B.cle(...c)] = k; }
      }
      if (e === "boutons2") {              // un bouton orange et sa porte orange (le violet est posé par le générateur)
        const o = prendre(([, y]) => y > 0 && y < h - 1), t = prendre(([, y]) => y > 1);
        if (!o || !t) return false; f[B.cle(...o)] = "P"; f[B.cle(...t)] = "Q";
      }
      if (e === "inverseur") {             // un tapis, et l'inverseur au-dessus de sa ligne
        const d = r.choix(["<", ">"]), lg = r.entier(2, 3), y = r.entier(2, h - 3), x0 = r.entier(0, l - lg);
        for (let x = x0; x < x0 + lg; x++) { if (f[B.cle(x, y)]) return false; f[B.cle(x, y)] = d; prendre(([a, b]) => a === x && b === y); }
        const c = prendre(([, yy]) => yy > 0 && yy < y); if (!c) return false; f[B.cle(...c)] = "I";
      }
      // le bouton est posé par le générateur (spec.bouton) ; la porte relais, après la construction (essai)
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
    bouton: (spec.elements || []).includes("bouton") || (spec.elements || []).includes("boutons2"), ajouter: ajouter(spec), limite: 1,
  };
  const brut = G.construire(g, r);
  if (!brut) return null;
  if ((spec.elements || []).includes("relais")) {
    // porte relais : sur une case où passe la bille 1, puis une autre bille (elle lui ouvre le passage)
    const vus = brut.niveau.rouge && B.simuler(brut.niveau, brut.pieces).etapes.reduce((v, e) => { e.billes.forEach((b, i) => { if (b.y > 0 && b.y < spec.h - 1) (v[i] = v[i] || new Set()).add(B.cle(b.x, b.y)); }); return v; }, []);
    const cases = vus ? [...vus[0]].filter((c) => vus.slice(1).some((v) => v && v.has(c)) && !brut.niveau.fixes[c] && !brut.pieces.some((p) => B.cle(p.x, p.y) === c)) : [];
    if (!cases.length) return null;
    brut.niveau.fixes[r.choix(cases)] = "x";
  }
  const n = G.affiner(brut.niveau, brut.pieces, { maxSol: spec.maxSol, limite: spec.limite || 4e5, tours: spec.classe === "defi" ? 40 : 30 }, r);
  if (!n) return null;
  const lim = spec.limite || 4e5;
  if (B.simuler(n, []).gagne) return null;
  // à deux billes ou plus, au plus une tombe seule dans son trou
  const vide = B.simuler(n, []);
  if (spec.billes > 1 && Object.values(vide.raisons).filter((x) => x === "ok").length > (spec.seule ?? 1)) return null;   // défi : aucune
  if (n.stock.bascule && B.resoudreVite(n, { ...n.stock, bascule: 0, rampe: (n.stock.rampe || 0) + n.stock.bascule }, lim).solutions.length) return null;
  if (n.stock.tremplin && B.resoudreVite(n, { ...n.stock, tremplin: 0, rampe: (n.stock.rampe || 0) + n.stock.tremplin }, lim).solutions.length) return null;
  // chaque nouvelle pièce est nécessaire : remplacée par une rampe, plus de solution
  for (const t of ["rampeR", "rampeB", "verre"]) if (n.stock[t] && B.resoudreVite(n, { ...n.stock, [t]: 0, rampe: (n.stock.rampe || 0) + n.stock[t] }, lim).solutions.length) return null;
  for (const o of ["O", "P", "I"]) if (Object.values(n.fixes).includes(o) && B.resoudreVite(sans(n, (v) => v === o), n.stock, lim).solutions.length) return null;
  // porte relais : redevenue une simple porte rouge, plus de solution
  if (Object.values(n.fixes).includes("x") && B.resoudreVite({ ...n, fixes: Object.fromEntries(Object.entries(n.fixes).map(([c, v]) => [c, v === "x" ? "r" : v])) }, n.stock, lim).solutions.length) return null;
  // chaque élément posé sert : une bille y passe pendant la solution
  for (const e of spec.elements || []) {
    const filtre = { visse: (v) => v === "D" || v === "G", porte: (v) => "rbv".includes(v) && v !== "", tapis: (v) => v === "<" || v === ">", tuyau: (v) => v === "E1", bouton: (v) => v === "O",
      portes2: (v) => "rbv".includes(v) && v !== "", relais: (v) => v === "x", boutons2: (v) => v === "P", inverseur: (v) => v === "I" }[e];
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

/** « Tout est déjà posé » : un niveau construit, dont une seule orientation des pièces gagne ; au départ, au moins 4
 *  pièces sont mal tournées. → niveau (poses : pièces en place au départ, stock vide). */
function chercherPose(spec, num) {
  for (let t = 0; ; t++) {
    const r = G.hasard(num * 100003 + t);
    const c = G.construire({ ...spec, pieces: spec.types.length }, r);
    if (!c) continue;
    const { niveau: n, pieces } = c, k = pieces.length;
    if (B.simuler(n, []).gagne) continue;
    let gagnes = 0, bon = null;
    for (let m = 0; m < 1 << k && gagnes < 2; m++) {
      const p = pieces.map((q, i) => ({ ...q, d: m >> i & 1 ? 1 : -1 }));
      if (B.simuler(n, p).gagne) { gagnes++; bon = p; }
    }
    if (gagnes !== 1) continue;
    const poses = bon.map((q) => ({ ...q, d: r() < .7 ? -q.d : q.d }));
    if (poses.filter((q, i) => q.d !== bon[i].d).length < 4) continue;
    const v = { nom: "Tout est posé", l: n.l, h: n.h, fixes: n.fixes };
    for (const col of B.COULEURS) if (n[col]) v[col] = n[col];
    return Object.assign(v, { stock: {}, poses, solution: bon, fiches: [], classe: spec.classe });
  }
}

function fichier(n) { return path.join(DOSSIER, String(n).padStart(3, "0") + ".json"); }

function chercher(de, a) {
  fs.mkdirSync(DOSSIER, { recursive: true });
  // plusieurs chercheurs en parallèle : chacun prend le prochain niveau libre (fichier .verrou)
  for (let n = de; n <= a; n++) {
    if (fs.existsSync(fichier(n))) continue;
    try { fs.closeSync(fs.openSync(fichier(n) + ".verrou", "wx")); } catch (e) { continue; }
    let spec = recette(n);
    if (spec.fixe) { fs.writeFileSync(fichier(n), JSON.stringify(spec.fixe)); fs.rmSync(fichier(n) + ".verrou", { force: true }); continue; }
    const t0 = Date.now();
    if (spec.pose) { const v = chercherPose(spec, n); fs.writeFileSync(fichier(n), JSON.stringify(v)); fs.rmSync(fichier(n) + ".verrou", { force: true });
      console.log(`${n} tout est posé ${v.l}×${v.h} ${v.solution.length} pièces ${((Date.now() - t0) / 1000).toFixed(0)} s`); continue; }
    let niveau = null, tentative = +(process.env.DEBUT_ESSAI || 0);
    for (; !niveau; tentative++) {
      const r = G.hasard(n * 100003 + tentative);
      // après beaucoup d'échecs, la recette s'assouplit un peu (un élément de moins, un peu plus de solutions)
      // puis, s'il le faut, la bascule redevient une rampe quand il y a déjà un tremplin
      // porte relais, boutons de couleur, inverseur : contraintes fortes ; après 200 essais, l'élément disparaît
      if (tentative > 200) spec = { ...spec, elements: (spec.elements || []).filter((e) => !["relais", "boutons2", "inverseur"].includes(e)) };
      let s = tentative > 400 ? { ...spec, elements: (spec.elements || []).slice(0, 1), maxSol: spec.maxSol + (spec.classe === "defi" ? 0 : 1) } : spec;
      // défi : après 120 essais, la bascule redevient une rampe et l'élément disparaît (sinon trop long à trouver)
      if (tentative > 120 && s.classe === "defi") s = { ...s, types: s.types.map(() => "rampe"), elements: [] };
      if (tentative > 150 && s.types.includes("tremplin") && s.types.includes("bascule")) s = { ...s, types: s.types.map((t) => (t === "bascule" ? "rampe" : t)) };
      // grands plateaux : la bascule peut rendre la recherche très longue ; après 120 essais elle redevient une rampe
      if (tentative > 120 && (s.classe === "g" || s.classe === "x")) s = { ...s, types: s.types.map((t) => (t === "bascule" ? "rampe" : t)) };
      // grand plateau à 3 billes : le tremplin aussi peut bloquer la recherche ; après 300 essais il redevient une rampe
      if (tentative > 300 && (s.classe === "g" || s.classe === "x")) s = { ...s, types: s.types.map(() => "rampe") };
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

module.exports = { recette, CLASSES, ARRIVEE, estDefi, estPose, _essai: (s, r) => essai(s, r) };
if (require.main === module) {
  const [, , quoi = "plan", de = "1", a = String(TOTAL)] = process.argv;
  if (quoi === "plan") plan();
  else if (quoi === "chercher") chercher(+de, +a);
  else if (quoi === "assembler") assembler();
  else if (quoi === "portes") portes();
}
