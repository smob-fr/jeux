// Génère les niveaux du jeu (1 à 1000) d'après un plan fixe : chaque numéro a sa recette (taille, billes, pièces,
// éléments, nombre de solutions permis), tirée avec une graine qui ne dépend que du numéro. Chaque niveau trouvé
// est écrit dans outils/gen/NNN.json : on peut arrêter et relancer, les niveaux déjà faits sont gardés.
//
//   node outils/generer-niveaux.cjs plan                 affiche le plan (classe, taille, éléments) sans rien chercher
//   node outils/generer-niveaux.cjs chercher [de] [a]     cherche les niveaux manquants (en lancer plusieurs en parallèle ;
//                                                        effacer les gen/*.verrou laissés par un chercheur arrêté)
//   node outils/generer-niveaux.cjs portes               soude une 2e case à certaines portes des niveaux déjà trouvés
//   node outils/generer-niveaux.cjs reprendre            remet dans gen/ les niveaux déjà publiés (niveaux.js), sans les chercher
//   node outils/generer-niveaux.cjs assembler            écrit niveaux.js à partir des niveaux trouvés
const fs = require("fs"), path = require("path");
const B = require("../moteur.js"), G = require("./generateur.cjs");
const ANCIENS = require("./anciens-niveaux.cjs");
const M = require("./melanges.cjs");
const S = require("./suite.cjs");
const L = require("./grand-melange.cjs");
const DOSSIER = process.env.GEN_DOSSIER || path.join(__dirname, "gen");
const TOTAL = 1000;  // Sébastien : 100 niveaux (16/12), 101 à 200 (25/12), 201 à 400 (28/12, suite.cjs), 401 à 1000 (30/12, grand-melange.cjs)

// Arrivée des éléments (fiche « Nouveau ! » au niveau indiqué)
const ARRIVEE = { visse: 6, bouton: 8, bascule: 14, porte: 24, tapis: 36, tuyau: 48, tremplin: 60, verte: 72,
  // nouveautés validées par Sébastien le 21/12 (maquette_variete_pieces ; pas de pièces en trop), puis le 24/12
  // (maquette_murs_de_portes) : la porte relais est retirée ; murs de portes, « ouvrir pour l'autre » et deux murs à 3 billes
  mur: 54, ouvrir: 62, pose: 66, verre: 78, boutons2: 86, deuxmurs: 86, inverseur: 94,
  // après le 100 (maquette « après le niveau 100 », Sébastien 24-25/12) : tout se mélange (2 ou 3 éléments par niveau),
  // environ un niveau sur trois construit autour de la réaction en chaîne, et quatre nouveautés
  aiguillage: 101, deuxcoups: 103, unpassage: 106, raccourci: 108, portillon: 111 };   // avancées le 26/12 pour servir plus souvent
/** Nouveautés d'après le 100 : posées autour de la construction (voir nouveaute). Une seule par niveau, comme les murs. */
const NOUVEAUX = ["aiguillage", "deuxcoups", "unpassage", "raccourci", "portillon"];
/** Éléments « mur » : posés après la construction, sur le trajet de la solution (voir murer). */
const MURS = ["mur", "ouvrir", "deuxmurs"];
/** « Tout est déjà posé » : 6 ou 7 pièces en place, on ne peut que les retourner (environ 1 niveau sur 12 dès le 66). */
const POSES = new Set([79, 91]);
const estPose = (n) => POSES.has(n) || (n > 200 ? n % 12 === 7 : M.POSES.includes(n));

/** Classe de chaque niveau à partir du 20 : f(acile), m(oyen), d(ifficile), mélangées au hasard, jamais deux
 *  difficiles de suite. g : grand plateau, x : maxi plateau, defi : niveau défi.
 *  Plan validé par Sébastien le 18/12 (maquette_defis_v2) :
 *  - un défi tous les 8 niveaux dès le 20 (20, 28, 36…), décalé au suivant s'il tombe sur un niveau écrit à la main ;
 *  - grands plateaux au 30, 35, 40, 45, puis dès le 50 environ un sur 3 (numéros en 0, 3, 5, 8) ; maxi au 70, 90, 110… */
function estDefi(n) {
  if (n < 20) return false;
  if (n > 200) return S.sorte(n) === "defi";
  if (n > 100) return n % 10 === 0;     // Sébastien, 26/12 : un niveau difficile tous les 5, un sur deux est un défi
  if ((n - 20) % 8 === 0) return !ANCIENS[n];
  return (n - 21) % 8 === 0 && !!ANCIENS[n - 1];
}
/** Contre la montre (maquette « chrono direct », Sébastien 26/12) : environ 1 niveau sur 10 dès le 33, jamais à côté d'un défi.
 *  `chrono` : le temps en secondes pour analyser et tout poser. 8 s : pièces déjà posées, à retourner ; 10 à 12 s : 3 pièces ;
 *  15 s : 4 pièces et une seule solution. Deux billes et petits plateaux : il faut pouvoir les lire d'un coup d'œil. */
const R3 = ["rampe", "rampe", "rampe"], RT = ["rampe", "rampe", "tremplin"];
const CHRONO = {
  33: { chrono: 12, types: R3 },
  42: { chrono: 12, types: ["bascule", "rampe", "rampe"] },
  56: { chrono: 12, types: R3, elements: ["mur"] },
  67: { chrono: 8, pose: true },
  74: { chrono: 12, types: RT },
  87: { chrono: 8, pose: true },
  96: { chrono: 10, types: RT, elements: ["mur"] },
  102: { chrono: 12, types: ["bascule", "rampe", "rampe", "rampe"], elements: ["aiguillage"] },   // la bascule devient l'aiguillage
  113: { chrono: 8, pose: true },
  122: { chrono: 10, types: RT, elements: ["tapis"] },
  138: { chrono: 10, types: R3, elements: ["raccourci"] },
  152: { chrono: 15, types: ["rampe", "rampe", "rampe", "rampe"], elements: ["ouvrir"], maxSol: 1, h: 7 },
  162: { chrono: 10, types: R3, elements: ["portillon"] },
  177: { chrono: 8, pose: true },
  183: { chrono: 15, types: ["bascule", "rampe", "rampe", "rampe", "rampe"], elements: ["aiguillage"], maxSol: 1, h: 7 },
  192: { chrono: 10, types: R3, elements: ["unpassage"] },
};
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
  if (k === "g" || k === "x") return false;   // grand plateau à 3 billes : plus de 20 minutes de recherche chacun
  return r() < .4;
}
const CLASSES = classes();

/** Niveaux de melanges.cjs (26/12) : 101 à 200 et défis d'avant le 100, sauf ceux écrits à la main et contre la montre. */
const MELANGES = M.plan(new Set([...Object.keys(ANCIENS), ...Object.keys(CHRONO)].map(Number)));

/** La recette du niveau n : un niveau écrit à la main, ou une spec pour le générateur. */
function recette(n) {
  if (ANCIENS[n]) return { fixe: ANCIENS[n] };
  if (MELANGES[n]) return { melange: true, ...MELANGES[n] };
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
  if (CHRONO[n]) {
    const c = { l: 6, h: 6, billes: 2, classe: "chrono", ...CHRONO[n] };
    if (c.pose) return { ...c, h: 7, types: ["rampe", "rampe", "rampe", "rampe", "bascule"], blocs: [1, 3], tournees: [2, 3] };
    return { maxSol: 3, elements: [], blocs: [0, 2], portesUtiles: n >= ARRIVEE.mur, chaine: false, seule: 0, ...c };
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
    // nouvelle pièce : rampe de verre (dès le 78), souvent juste après son arrivée (la rampe de couleur est retirée, 24/12)
    const libre = () => types.findIndex((t, i) => t === "rampe" && i > 0);
    if (deja("verre") && !grand && r() < (recent("verre") ? .7 : .3) && libre() >= 0) types[libre()] = "verre";
  }
  // éléments fixes : 0 à 2, avec le dernier arrivé plus souvent
  // dès le 54, plus de porte isolée qu'on peut contourner : les portes viennent en murs (Sébastien, 23/12)
  const possibles = ["visse", "bouton", "porte", "tapis", "tuyau", "boutons2", "inverseur"].filter(deja)
    .filter((e) => !(n >= ARRIVEE.mur && e === "porte"))
    .filter((e) => !(grand && ["boutons2", "inverseur"].includes(e)));   // grands plateaux : recherche trop longue
  const elements = [];
  for (const e of possibles) if (recent(e) && !(grand && elements.length)) elements.push(e);
  for (const e of r.melange(possibles.slice())) if (elements.length < (grand ? 1 : r.entier(0, 2)) && !elements.includes(e)) elements.push(e);
  // un mur de portes dans environ un niveau sur deux dès le 54 (souvent juste après l'arrivée de chaque sorte), jamais sur les grands
  // plateaux ; deux murs seulement à 3 billes
  if (!grand && deja("mur")) {
    const murs = MURS.filter(deja).filter((e) => e !== "deuxmurs" || billes === 3);
    const recents = murs.filter(recent);
    if (recents.length || r() < .5) { elements.splice(1); elements.push(recents.length ? recents[0] : r.choix(murs)); }
  }
  let chaine = false;
  if (n > 100 && !grand) {
    // après le 100 : 2 ou 3 éléments mélangés, dont au plus un mur ou une nouveauté (la dernière arrivée plus souvent),
    // et jamais la même combinaison trois fois de suite
    const poses = [...MURS, ...NOUVEAUX].filter(deja).filter((e) => e !== "deuxmurs" || billes === 3)
      // deux cadenas : seulement à 2 billes (à 3, les trajets construits ne se croisent presque jamais : le n° 121, fait main, suffit)
      .filter((e) => e !== "deuxcoups" || (billes === 2 && r() < .5));
    const fixes = possibles.filter((e) => !["bouton"].includes(e) || r() < .5);
    for (let essaiCombi = 0; essaiCombi < 20; essaiCombi++) {
      elements.length = 0;
      const nouv = poses.filter((e) => NOUVEAUX.includes(e) && recent(e));
      const pose = nouv.length ? nouv[0] : r() < .75 ? r.choix(poses) : null;
      // avec une nouveauté : un seul autre élément, ni inverseur ni boutons de couleur (sinon la recherche dure des heures)
      const nouveau = pose && NOUVEAUX.includes(pose);
      const voulu = nouveau ? 1 : r.entier(2, 3) - (pose ? 1 : 0);
      for (const e of r.melange(fixes.slice())) if (elements.length < voulu && !(nouveau && ["inverseur", "boutons2"].includes(e))) elements.push(e);
      if (pose) elements.push(pose);
      // avec une nouveauté, des pièces simples : des rampes, plus une bascule (aiguillage) ou au plus un tremplin
      if (nouveau) for (let i = 0; i < types.length; i++) if (types[i] === "verre" || (types[i] === "bascule" && !["aiguillage", "deuxcoups"].includes(pose))) types[i] = "rampe";
      // deux cadenas : après le bouton, les deux billes doivent se séparer ; une bascule s'en charge
      if (pose === "deuxcoups" && !types.includes("bascule")) types[0] = "bascule";
      if (pose === "aiguillage") for (let i = 0; i < types.length; i++) if (types[i] === "tremplin") types[i] = "rampe";
      // aiguillage : la bascule de la construction devient l'aiguillage vissé ; une pièce de plus pour en garder 3 à poser
      if (pose === "aiguillage" && !types.includes("bascule")) types[0] = "bascule";
      if (pose === "aiguillage" && types.length === nb && nb === 3) types.push("rampe");
      const cle = (e) => e.slice().sort().join("+"), p1 = recette.memo?.[n - 1], p2 = recette.memo?.[n - 2];
      if (!(p1 && p2 && cle(p1) === cle(elements) && cle(p2) === cle(elements))) break;
    }
    // la réaction en chaîne : la bille suivante a besoin de ce que la précédente a fait (Sébastien, 24/12 : « pas une règle
    // pour tous », le but de certains niveaux, un peu plus souvent après le 100)
    chaine = r() < .35 || ["aiguillage", "deuxcoups", "portillon"].some((e) => elements.includes(e));
    (recette.memo = recette.memo || {})[n] = elements.slice();
  }
  return { l, h, billes, types, maxSol, elements, blocs: k === "x" ? [1, 3] : [0, 2], classe: k, portesUtiles: n >= ARRIVEE.mur, chaine };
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
      if (e === "boutons2") {              // un bouton orange et sa porte orange (le violet est posé par le générateur)
        const o = prendre(([, y]) => y > 0 && y < h - 1), t = prendre(([, y]) => y > 1);
        if (!o || !t) return false; f[B.cle(...o)] = "P"; f[B.cle(...t)] = "Q";
      }
      if (e === "inverseur") {             // un tapis, et l'inverseur au-dessus de sa ligne
        const d = r.choix(["<", ">"]), lg = r.entier(2, 3), y = r.entier(2, h - 3), x0 = r.entier(0, l - lg);
        for (let x = x0; x < x0 + lg; x++) { if (f[B.cle(x, y)]) return false; f[B.cle(x, y)] = d; prendre(([a, b]) => a === x && b === y); }
        const c = prendre(([, yy]) => yy > 0 && yy < y); if (!c) return false; f[B.cle(...c)] = "I";
      }
      // porte à un seul passage, portillon : posés avant la construction, les pièces s'arrangent autour
      if (e === "unpassage" || e === "portillon") {
        const c = prendre(([, y]) => y >= 1 && y <= Math.min(4, h - 3)); if (!c) return false;
        f[B.cle(...c)] = e === "unpassage" ? "U" : r.choix(["W", "M"]);
      }
      // le bouton est posé par le générateur (spec.bouton) ; les murs et les autres nouveautés, après la construction
    }
  };
}

/** Une case où passe une bille pendant la solution ? */
/** Réaction en chaîne : sans les billes d'avant, la bille suivante n'arrive pas (avec la même solution). À 3 billes, il
 *  suffit qu'un des deux maillons en dépende (les deux à la fois rendaient la recherche trop longue). */
function enChaine(n, solution) {
  const noms = B.COULEURS.filter((c) => n[c]);
  return noms.slice(1).some((c, j) => { const m = { ...n }; for (const a of noms.slice(0, j + 1)) delete m[a]; return B.simuler(m, solution).raisons[c] !== "ok"; });
}

function touche(niveau, solution, filtre) {
  return B.simuler(niveau, solution).etapes.some((e) => e.billes.some((b) => filtre(niveau.fixes[B.cle(b.x, b.y)] || "")));
}

const sans = (n, filtre) => ({ ...n, fixes: Object.fromEntries(Object.entries(n.fixes).filter(([, v]) => !filtre(v))) });

const PORTES = ["r", "b", "v", "T", "Q"];
const PORTE_DE = { rouge: "r", bleue: "b", verte: "v" };
/** Pose un mur de portes sur un niveau construit (maquette_murs_de_portes, 24/12) : une rangée de blocs sur toute la largeur,
 *  percée là où passe chaque bille de la solution.
 *  - mur : chaque bille passe par la porte de sa couleur ;
 *  - ouvrir : la bille 1 par sa porte, la bille 2 par une porte violette qu'ouvre un bouton sur le trajet de la bille 1 ;
 *  - deuxmurs (3 billes) : en haut, un mur rouge, bleu, vert ; en bas, la bille 1 par sa porte, la 2 par une porte violette
 *    (bouton sur le trajet de la 1), la 3 par une porte orange (bouton sur le trajet de la 2).
 *  → true si le mur est posé (niveau modifié). */
function murer(n, pieces, sorte, r) {
  const noms = B.COULEURS.filter((c) => n[c]);
  const et = B.simuler(n, pieces).etapes;
  const vus = noms.map((_, i) => new Set(et.map((e) => e.billes[i]).filter((b) => b.y >= 0 && b.y < n.h).map((b) => B.cle(b.x, b.y))));
  const f = n.fixes, occupe = (k) => f[k] || pieces.some((p) => B.cle(p.x, p.y) === k) || B.tuyaux(n).corps.has(k);
  const traverse = (y) => {                       // la case où chaque bille croise la ligne y : une seule, libre, différente
    const t = vus.map((v) => [...v].filter((k) => +k.split(",")[1] === y));
    if (t.some((a) => a.length !== 1 || occupe(a[0]))) return null;
    const ks = t.map((a) => a[0]); return new Set(ks).size === ks.length ? ks : null;
  };
  // la ligne du mur ne doit rien couper d'autre : aucune pièce ni élément sur la rangée
  const rangee = (y) => [...Array(n.l).keys()].every((x) => { const k = B.cle(x, y);
    return (!f[k] || f[k] === "#") && !pieces.some((p) => p.x === x && p.y === y) && !B.tuyaux(n).corps.has(k); });
  const poser = (y, portes) => { for (let x = 0; x < n.l; x++) { const k = B.cle(x, y); if (!f[k]) f[k] = "#"; } Object.assign(f, portes); };
  const avant = (i, y0, y1) => [...vus[i]].filter((k) => { const y = +k.split(",")[1]; return y > y0 && y < y1 && !occupe(k); });
  const lignes = (de, a) => r.melange([...Array(Math.max(0, a - de + 1)).keys()].map((i) => de + i));
  if (sorte === "mur" || (sorte === "deuxmurs" && noms.length < 3)) {
    for (const y of lignes(2, n.h - 3)) { const t = traverse(y); if (t && rangee(y)) { poser(y, Object.fromEntries(t.map((k, i) => [k, PORTE_DE[noms[i]]]))); return true; } }
    return false;
  }
  if (sorte === "ouvrir") {
    for (const y of lignes(3, n.h - 2)) {
      const t = traverse(y), b = t && rangee(y) && avant(0, 0, y);
      if (!t || !b || !b.length) continue;
      const portes = { [t[0]]: PORTE_DE[noms[0]], [t[1]]: "T" };
      if (t[2]) portes[t[2]] = PORTE_DE[noms[2]];
      poser(y, portes); f[r.choix(b)] = "O"; return true;
    }
    return false;
  }
  for (const y1 of lignes(2, 3)) for (const y2 of lignes(y1 + 2, n.h - 2)) {
    const t1 = traverse(y1), t2 = traverse(y2);
    if (!t1 || !t2 || !rangee(y1) || !rangee(y2)) continue;
    const b0 = avant(0, y1, y2), b1 = avant(1, y1, y2).filter((k) => !b0.includes(k) || b0.length > 1);
    if (!b0.length || !b1.length) continue;
    poser(y1, Object.fromEntries(t1.map((k, i) => [k, PORTE_DE[noms[i]]])));
    poser(y2, { [t2[0]]: "r", [t2[1]]: "T", [t2[2]]: "Q" });
    const o = r.choix(b0); f[o] = "O";
    const p = b1.filter((k) => k !== o); if (!p.length) return false;
    f[r.choix(p)] = "P"; return true;
  }
  return false;
}

/** Pose une nouveauté d'après le 100 sur un niveau construit (maquette « après le niveau 100 ») ; → true si c'est fait.
 *  - aiguillage : la bascule de la construction, si deux billes y passent, est vissée au plateau ;
 *  - deuxcoups : un bouton à deux coups où passent deux billes, et la porte violette sur le trajet d'une bille d'après ;
 *  - raccourci : une porte à un seul passage où passe la bleue (pas la rouge), et où la rouge passerait sans aucune pièce. */
function nouveaute(n, pieces, sorte, r) {
  const noms = B.COULEURS.filter((c) => n[c]);
  const et = B.simuler(n, pieces).etapes;
  const vus = noms.map((_, i) => [...new Set(et.map((e) => e.billes[i]).filter((b) => b.y >= 1 && b.y < n.h - 1).map((b) => B.cle(b.x, b.y)))]);
  const libre = (k) => !n.fixes[k] && !pieces.some((p) => B.cle(p.x, p.y) === k) && !B.tuyaux(n).corps.has(k);
  if (sorte === "aiguillage") {
    const p = pieces.find((q) => q.type === "bascule"); if (!p) return false;
    const k = B.cle(p.x, p.y); if (vus.filter((v) => v.includes(k)).length < 2) return false;
    pieces.splice(pieces.indexOf(p), 1); n.fixes[k] = p.d === 1 ? "A" : "a";
    n.stock = { ...n.stock, bascule: n.stock.bascule - 1 }; if (!n.stock.bascule) delete n.stock.bascule;
    return pieces.length >= 3;
  }
  if (sorte === "deuxcoups") {
    // le bouton : une case où passent au moins deux billes ; la 2e qui y passe (j) ouvre la porte. La porte : sur le trajet
    // de la bille j après le bouton, ou d'une bille suivante, jamais sur le trajet d'une bille d'avant j
    const choix = [];
    for (const k of new Set(vus.flat())) {
      if (!libre(k)) continue;
      const j = vus.map((v, i) => (v.includes(k) ? i : -1)).filter((i) => i >= 0)[1];
      if (j === undefined) continue;
      for (let m = j; m < noms.length; m++) for (const t of vus[m]) {
        if (t === k || !libre(t) || vus.slice(0, j).some((v) => v.includes(t))) continue;
        if (vus[j].includes(t) && vus[j].indexOf(t) < vus[j].indexOf(k)) continue;
        choix.push([k, t]);
      }
    }
    const c = choix.length && r.choix(choix); if (!c) return false;
    n.fixes[c[0]] = "K"; n.fixes[c[1]] = "T"; return true;
  }
  if (sorte === "raccourci") {
    const vide = B.simuler(n, []).etapes.map((e) => e.billes[0]).filter((b) => b.y >= 1).map((b) => B.cle(b.x, b.y));
    const k = r.choix(vus[1].filter((q) => libre(q) && !vus[0].includes(q) && vide.includes(q))); if (!k) return false;
    n.fixes[k] = "U"; return true;
  }
  return true;
}

/** Un essai de construction pour la recette ; → niveau ou null. */
function essai(spec, r) {
  const g = {
    l: spec.l, h: spec.h, billes: spec.billes, pieces: spec.types.length, types: spec.types, blocs: spec.blocs,
    bouton: ["bouton", "boutons2"].some((e) => (spec.elements || []).includes(e)), ajouter: ajouter(spec), limite: 1,
  };
  const brut = G.construire(g, r);
  if (!brut) return null;
  const mur = (spec.elements || []).find((e) => MURS.includes(e));
  // le mur ne doit pas casser la solution (un tremplin a besoin de place au-dessus, par exemple)
  if (mur && (!murer(brut.niveau, brut.pieces, mur, r) || !B.simuler(brut.niveau, brut.pieces).gagne)) return null;
  const nouv = (spec.elements || []).find((e) => NOUVEAUX.includes(e));
  if (nouv && (!nouveaute(brut.niveau, brut.pieces, nouv, r) || !B.simuler(brut.niveau, brut.pieces).gagne)) return null;
  const n = G.affiner(brut.niveau, brut.pieces, { maxSol: spec.maxSol, limite: spec.limite || 4e5, tours: spec.classe === "defi" ? 40 : 30 }, r);
  if (!n) return null;
  const lim = spec.limite || 4e5;
  if (B.simuler(n, []).gagne || !B.simuler(n, n.solution).gagne) return null;
  // à deux billes ou plus, au plus une tombe seule dans son trou
  const vide = B.simuler(n, []);
  if (spec.billes > 1 && Object.values(vide.raisons).filter((x) => x === "ok").length > (spec.seule ?? 1)) return null;   // défi : aucune
  if (n.stock.bascule && B.resoudreVite(n, { ...n.stock, bascule: 0, rampe: (n.stock.rampe || 0) + n.stock.bascule }, lim).solutions.length) return null;
  if (n.stock.tremplin && B.resoudreVite(n, { ...n.stock, tremplin: 0, rampe: (n.stock.rampe || 0) + n.stock.tremplin }, lim).solutions.length) return null;
  // chaque nouvelle pièce est nécessaire : remplacée par une rampe, plus de solution
  for (const t of ["verre"]) if (n.stock[t] && B.resoudreVite(n, { ...n.stock, [t]: 0, rampe: (n.stock.rampe || 0) + n.stock[t] }, lim).solutions.length) return null;
  for (const o of ["O", "P", "I"]) if (Object.values(n.fixes).includes(o) && B.resoudreVite(sans(n, (v) => v === o), n.stock, lim).solutions.length) return null;
  // dès le 54, chaque porte est indispensable : remplacée par un bloc, plus de solution (Sébastien, 23/12)
  if (spec.portesUtiles) for (const c of Object.keys(n.fixes).filter((c) => PORTES.includes(n.fixes[c])))
    if (B.resoudreVite({ ...n, fixes: { ...n.fixes, [c]: "#" } }, n.stock, lim).solutions.length) return null;
  // nouveautés d'après le 100 : chacune sert, et sert comme elle le doit
  const ou = (v) => Object.keys(n.fixes).find((c) => n.fixes[c] === v);
  const nb = (m) => B.resoudreVite(m, m.stock, lim).solutions.length;
  const avec = (c, v) => { const f = { ...n.fixes }; if (v) f[c] = v; else delete f[c]; return { ...n, fixes: f }; };
  for (const v of ["A", "a"]) { const c = ou(v); if (c && (nb(avec(c, "D")) || nb(avec(c, "G")))) return null; }   // vissé d'un seul côté, plus de solution
  { const c = ou("K"); if (c && nb(avec(c, null))) return null; }
  { const c = ou("U"); if (c && (nb(avec(c, "#")) || nb(avec(c, null)) <= nb(n))) return null; }                  // la porte sert, et sa fermeture aussi
  for (const v of ["W", "M"]) { const c = ou(v); if (c && (nb(avec(c, null)) || nb(avec(c, v === "W" ? "D" : "G")))) return null; }   // ni vide ni rampe d'avance
  if (spec.chaine && !enChaine(n, n.solution)) return null;
  // chaque élément posé sert : une bille y passe pendant la solution
  for (const e of spec.elements || []) {
    const filtre = { visse: (v) => v === "D" || v === "G", porte: (v) => "rbv".includes(v) && v !== "", tapis: (v) => v === "<" || v === ">", tuyau: (v) => v === "E1", bouton: (v) => v === "O",
      boutons2: (v) => v === "P", inverseur: (v) => v === "I", mur: (v) => "rbv".includes(v) && v !== "", ouvrir: (v) => v === "T", deuxmurs: (v) => v === "Q",
      aiguillage: (v) => v === "A" || v === "a", deuxcoups: (v) => v === "K", unpassage: (v) => v === "U", raccourci: (v) => v === "U", portillon: (v) => v === "W" || v === "M" }[e];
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
    // dès le 54, chaque case de la porte doit rester indispensable (sinon niveaux 105 et 170 de la 0.9.0)
    if (num >= ARRIVEE.mur && [t, c].some((q) => B.resoudreVite({ ...n2, fixes: { ...n2.fixes, [q]: "#" } }, n2.stock, 4e5, 1).solutions.length)) continue;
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
 *  pièces sont mal tournées (contre la montre : 2 ou 3, spec.tournees). → niveau (poses : pièces en place au départ, stock vide). */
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
    const [mini, maxi] = spec.tournees || [4, k], mal = poses.filter((q, i) => q.d !== bon[i].d).length;
    if (mal < mini || mal > maxi) continue;
    const v = { nom: "Tout est posé", l: n.l, h: n.h, fixes: n.fixes };
    for (const col of B.COULEURS) if (n[col]) v[col] = n[col];
    return Object.assign(v, { stock: {}, poses, solution: bon, fiches: [], classe: spec.classe }, spec.chrono && { chrono: spec.chrono });
  }
}

function fichier(n) { return path.join(DOSSIER, String(n).padStart(3, "0") + ".json"); }

function chercher(de, a) {
  fs.mkdirSync(DOSSIER, { recursive: true });
  const suite = { ...S.plan(), ...L.plan() };
  // plusieurs chercheurs en parallèle : chacun prend le prochain niveau libre (fichier .verrou)
  for (let n = de; n <= a; n++) {
    if (fs.existsSync(fichier(n))) continue;
    try { fs.closeSync(fs.openSync(fichier(n) + ".verrou", "wx")); } catch (e) { continue; }
    if (suite[n]) {
      const t0 = Date.now(), { niveau: v, essais } = (n >= L.DE ? L : S).trouver(n, suite[n]);
      fs.writeFileSync(fichier(n), JSON.stringify(v)); fs.rmSync(fichier(n) + ".verrou", { force: true });
      console.log(`${n} ${suite[n].sorte} ${v.l}×${v.h} ${JSON.stringify(v.mesure || "maquette")} ${essais} essais ${((Date.now() - t0) / 1000).toFixed(0)} s`); continue;
    }
    let spec = recette(n);
    if (spec.fixe) { fs.writeFileSync(fichier(n), JSON.stringify(spec.fixe)); fs.rmSync(fichier(n) + ".verrou", { force: true }); continue; }
    const t0 = Date.now();
    if (spec.pose) { const v = chercherPose(spec, n); fs.writeFileSync(fichier(n), JSON.stringify(v)); fs.rmSync(fichier(n) + ".verrou", { force: true });
      console.log(`${n} tout est posé ${v.l}×${v.h} ${v.solution.length} pièces ${((Date.now() - t0) / 1000).toFixed(0)} s`); continue; }
    if (spec.melange) {
      const { niveau: v, essais, meca } = M.trouver(n, spec, { ajouter, murer }), sortie = { nom: spec.nom || "", l: v.l, h: v.h, fixes: v.fixes };
      for (const c of B.COULEURS) if (v[c]) sortie[c] = v[c];
      Object.assign(sortie, { stock: v.stock, solution: v.solution, fiches: [], classe: spec.classe });
      fs.writeFileSync(fichier(n), JSON.stringify(sortie)); fs.rmSync(fichier(n) + ".verrou", { force: true });
      console.log(`${n} ${spec.classe} ${v.l}×${v.h} [${meca.join(" ")}] sans réfléchir ${v.chance}, ${essais} essais ${((Date.now() - t0) / 1000).toFixed(0)} s`); continue;
    }
    let niveau = null, tentative = +(process.env.DEBUT_ESSAI || 0);
    for (; !niveau; tentative++) {
      const r = G.hasard(n * 100003 + tentative);
      // après beaucoup d'échecs, la recette s'assouplit un peu (un élément de moins, un peu plus de solutions)
      // puis, s'il le faut, la bascule redevient une rampe quand il y a déjà un tremplin
      // boutons de couleur, inverseur : contraintes fortes ; après 200 essais, l'élément disparaît
      if (tentative > 200) spec = { ...spec, elements: (spec.elements || []).filter((e) => !["boutons2", "inverseur"].includes(e)) };
      // un mur qui résiste : après 300 essais, le mur de portes simple prend sa place
      if (tentative > 300) spec = { ...spec, elements: (spec.elements || []).map((e) => (MURS.includes(e) ? "mur" : e)) };
      // (le mur de portes reste : c'est lui qu'on garde quand un élément disparaît)
      // porte à un seul passage qui résiste : après 300 essais, elle devient un raccourci (posée après la construction)
      if (tentative > 300) spec = { ...spec, elements: (spec.elements || []).map((e) => (e === "unpassage" ? "raccourci" : e)) };
      // réaction en chaîne voulue mais introuvable : après 350 essais, le niveau s'en passe (sauf avec une nouveauté qui l'exige)
      if (tentative > 350 && !(spec.elements || []).some((e) => ["aiguillage", "deuxcoups", "portillon"].includes(e))) spec = { ...spec, chaine: false };
      const pose = (e) => MURS.includes(e) || NOUVEAUX.includes(e);
      let s = tentative > 400 ? { ...spec, elements: [...(spec.elements || [])].sort((a, b) => pose(b) - pose(a)).slice(0, 1), maxSol: spec.maxSol + (spec.classe === "defi" ? 0 : 1) } : spec;
      // défi : après 120 essais, la bascule redevient une rampe et l'élément disparaît (sinon trop long à trouver)
      if (tentative > 120 && s.classe === "defi") s = { ...s, types: s.types.map(() => "rampe"), elements: [] };
      if (tentative > 150 && s.types.includes("tremplin") && s.types.includes("bascule") && !(s.elements || []).some((e) => ["aiguillage", "deuxcoups"].includes(e))) s = { ...s, types: s.types.map((t) => (t === "bascule" ? "rampe" : t)) };
      // grands plateaux : la bascule peut rendre la recherche très longue ; après 120 essais elle redevient une rampe
      if (tentative > 120 && (s.classe === "g" || s.classe === "x")) s = { ...s, types: s.types.map((t) => (t === "bascule" ? "rampe" : t)) };
      // maxi plateau : chaque essai prend 15 à 30 s ; après 60 essais, plus d'élément fixe (un bouton ou une rampe vissée
      // doivent prouver qu'ils servent, ce qui y est très long à vérifier)
      if (tentative > 60 && s.classe === "x") s = { ...s, elements: [] };
      // grand plateau à 3 billes : le tremplin aussi peut bloquer la recherche ; après 300 essais il redevient une rampe
      if (tentative > 300 && (s.classe === "g" || s.classe === "x")) s = { ...s, types: s.types.map(() => "rampe") };
      // 3 billes qui résistent : après 150 essais, la bascule redevient une rampe (sauf si elle fait l'aiguillage)
      if (tentative > 150 && s.billes === 3 && !(s.elements || []).includes("aiguillage")) s = { ...s, types: s.types.map((t) => (t === "bascule" ? "rampe" : t)) };
      // nouveauté à 3 billes qui résiste : après 150 essais, plus de tremplin et une solution de plus permise
      if (tentative > 150 && s.billes === 3 && (s.elements || []).some((e) => NOUVEAUX.includes(e)))
        s = { ...s, types: s.types.map((t) => (t === "tremplin" ? "rampe" : t)), maxSol: Math.max(s.maxSol, 2) };
      niveau = essai(s, r);
    }
    niveau = doublerPorte(niveau, n);
    const sortie = { nom: spec.nom || "", l: niveau.l, h: niveau.h, fixes: niveau.fixes };
    for (const c of B.COULEURS) if (niveau[c]) sortie[c] = niveau[c];
    Object.assign(sortie, { stock: niveau.stock, solution: niveau.solution, fiches: spec.fiches || fichesDe(n), classe: spec.classe, ...(spec.chrono && { chrono: spec.chrono }), mesure: niveau.mesure });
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

/** Remet dans gen/ les niveaux de niveaux.js : on peut alors ajouter des niveaux sans refaire les anciens. */
function reprendre() {
  fs.mkdirSync(DOSSIER, { recursive: true });
  require("../niveaux.js").forEach((v, i) => { if (!fs.existsSync(fichier(i + 1))) fs.writeFileSync(fichier(i + 1), JSON.stringify(v)); });
}

function plan() {
  const suite = { ...S.plan(), ...L.plan() };
  for (let n = 1; n <= TOTAL; n++) {
    if (suite[n]) { console.log(n, `${suite[n].sorte} [${suite[n].mecanismes.join(" ")}]`); continue; }
    const s = recette(n);
    console.log(n, s.melange ? `${s.classe} [${s.combinaisons.join(" | ")}] sans réfléchir ${s.chance.join(" à ")}, ≤${s.maxSol} sol.` : s.fixe ? `écrit à la main « ${s.fixe.nom} »` : `${s.classe} ${s.l}×${s.h} ${s.billes} bille(s) ${s.types.join("+")} [${(s.elements || []).join(",")}] ≤${s.maxSol} sol.`);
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
    `// vérification ; \`fiches\` sont les cartes « Nouveau ! » montrées avant le niveau ; \`classe\` : debut, f, m, d, g, x, defi, main, chrono ;\n` +
    `// \`chrono\` : secondes d'un niveau contre la montre.\n` +
    `(function (racine) {\n  "use strict";\n  const NIVEAUX = [\n${corps}\n  ];\n` +
    `  if (typeof module === "object" && module.exports) module.exports = NIVEAUX; else racine.NIVEAUX = NIVEAUX;\n})(typeof window === "object" ? window : globalThis);\n`);
  console.log(`niveaux.js : ${tous.length} niveaux`);
}

module.exports = { recette, CLASSES, ARRIVEE, CHRONO: { ...CHRONO, ...S.CHRONO, ...L.CHRONO }, estDefi, estPose, enChaine, _essai: (s, r) => essai(s, r) };
if (require.main === module) {
  const [, , quoi = "plan", de = "1", a = String(TOTAL)] = process.argv;
  if (quoi === "plan") plan();
  else if (quoi === "chercher") chercher(+de, +a);
  else if (quoi === "assembler") assembler();
  else if (quoi === "portes") portes();
  else if (quoi === "reprendre") reprendre();
}
