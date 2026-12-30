// Vérifie chaque niveau par recherche de toutes les solutions. Code de sortie 1 en cas d'échec.
const B = require("../moteur.js");
const NIVEAUX = require("../niveaux.js");
const { estDefi, CHRONO } = require("./generer-niveaux.cjs");
const R = require("./recherche.cjs"), M = require("./melanges.cjs"), S = require("./suite.cjs");
const { controler, rencontres } = require("./traversees.cjs");
const { spawn } = require("child_process"), CŒURS = Math.min(4, require("os").cpus().length);
const TOTAL = 1000;
const TOUT = process.argv.includes("--tout");     // recherche de toutes les solutions (lent : plusieurs minutes)
let echecs = 0;
/** Existe-t-il une solution (avec au plus `max` pièces) ? */
const gagnable = (n, stock = n.stock, max) => {
  const r = R.chercher(n, stock, { max, maxSol: 1, limite: 2e7 });
  if (!r.solutions.length && r.coupe) throw new Error("recherche trop longue");
  return r.solutions.length > 0;
};
const nbPieces = (n) => Object.values(n.stock).reduce((a, b) => a + b, 0);
/** Plus petite solution : une recherche limitée à k − 1 pièces ne doit rien trouver (aucune pièce inutile). */
const plusCourte = (n) => gagnable(n, n.stock, nbPieces(n) - 1);
/** « Tout est déjà posé » : perdu au départ, une seule orientation des pièces gagne, au moins 6 pièces (5 contre la montre). */
const verifierPose = (n, i) => {
  const pb = [], k = n.poses.length;
  if (B.simuler(n, n.poses).gagne) pb.push("gagné sans rien retourner");
  if (!B.simuler(n, n.solution).gagne) pb.push("la solution enregistrée échoue");
  if (n.solution.some((s, j) => s.x !== n.poses[j].x || s.y !== n.poses[j].y || s.type !== n.poses[j].type)) pb.push("solution et pièces posées ne correspondent pas");
  let gagnes = 0;
  for (let m = 0; m < 1 << k; m++) if (B.simuler(n, n.poses.map((q, j) => ({ ...q, d: m >> j & 1 ? 1 : -1 }))).gagne) gagnes++;
  if (gagnes !== 1) pb.push(`${gagnes} orientations gagnantes au lieu d'une`);
  if (k < (n.chrono ? 5 : 6)) pb.push("trop peu de pièces posées");
  if (pb.length || TOUT) console.log(`${pb.length ? "✗" : "✓"} niveau ${i + 1} « tout est posé »${pb.length ? " — " + pb.join(", ") : ""}`);
  echecs += pb.length;
};
/** Répare la machine : perdu au départ, au plus `repare` pièces changées dans la solution, pas moins, et peu de réparations possibles. */
const verifierReparer = (n, i) => {
  const pb = [], change = n.solution.filter((s, j) => ["x", "y", "d"].some((c) => s[c] !== n.poses[j][c])).length;
  const un = n.poses.flatMap((_, j) => S.changements(n, n.poses, j)).filter((p) => B.simuler(n, p, true).gagne).length;
  if (B.simuler(n, n.poses).gagne) pb.push("gagné sans rien réparer");
  if (!B.simuler(n, n.solution).gagne) pb.push("la solution enregistrée échoue");
  if (n.solution.some((s, j) => s.type !== n.poses[j].type)) pb.push("solution et pièces posées ne correspondent pas");
  if (change !== n.repare) pb.push(`${change} pièce(s) changée(s) au lieu de ${n.repare}`);
  if (n.repare === 1 ? un > 2 : un) pb.push(`${un} façon(s) de gagner avec une seule réparation`);
  if (n.poses.length < 3) pb.push("trop peu de pièces posées");
  if (pb.length || TOUT) console.log(`${pb.length ? "✗" : "✓"} niveau ${i + 1} « répare la machine »${pb.length ? " — " + pb.join(", ") : ""}`);
  echecs += pb.length;
};
/** Niveau piège : → le bouton piège ("O" ou "P"), que ne touche aucune solution, si l'autre bouton est nécessaire. */
const verifierPiege = (n) => {
  const sols = R.chercher(n).solutions;
  const touches = new Set(sols.flatMap((s) => B.simuler(n, s).etapes.flatMap((e) => e.billes.map((b) => n.fixes[B.cle(b.x, b.y)]))));
  const faux = ["O", "P"].filter((o) => Object.values(n.fixes).includes(o) && !touches.has(o));
  return sols.length && faux.length === 1 && ["O", "P"].some((o) => o !== faux[0] && touches.has(o)) ? faux[0] : null;
};
const verifier = (n, i) => {
  if (n.repare) return verifierReparer(n, i);
  if (n.poses) return verifierPose(n, i);
  const pb = [], k = nbPieces(n);
  if (B.simuler(n, []).gagne) pb.push("gagné sans rien poser");
  if (!B.simuler(n, n.solution).gagne) pb.push("la solution enregistrée échoue");
  if (n.solution.length !== k) pb.push("la solution n'utilise pas tout le stock");
  if (plusCourte(n)) pb.push("une pièce est inutile");
  const sans = (t) => ({ ...n.stock, [t]: 0, rampe: (n.stock.rampe || 0) + n.stock[t] });
  if (n.stock.bascule && gagnable(n, sans("bascule"))) pb.push("la bascule n'est pas nécessaire");
  if (n.stock.tremplin && gagnable(n, sans("tremplin"))) pb.push("le tremplin n'est pas nécessaire");
  if (n.stock.mur && gagnable(n, sans("mur"))) pb.push("le mur n'est pas nécessaire");
  if (n.stock.verre && gagnable(n, sans("verre"))) pb.push("la rampe de verre n'est pas nécessaire");
  // un bouton (violet O, orange P) ou un inverseur (I) sert : sans lui, plus de solution
  const sansFixe = (o) => ({ ...n, fixes: Object.fromEntries(Object.entries(n.fixes).filter(([, v]) => v !== o)) });
  // niveau piège : un des deux boutons ne sert jamais (aucune solution n'y passe), l'autre est nécessaire ; seules les
  // portes du bon chemin sont indispensables
  const piege = n.piege && verifierPiege(n);
  if (n.piege && !piege) pb.push("piège : il faut un bouton qu'aucune solution ne touche et un bouton nécessaire");
  for (const [o, nom] of [["O", "le bouton"], ["P", "le bouton orange"], ["I", "l'inverseur"]])
    if (o !== piege && Object.values(n.fixes).includes(o) && gagnable(sansFixe(o))) pb.push(`${nom} n'est pas nécessaire`);
  // dès le 54, chaque porte (rouge, bleue, verte, violette, orange) est indispensable : remplacée par un bloc, plus de
  // solution (Sébastien, 23/12 : « il faudrait que le parcours passe quasi obligatoirement par ces portes »)
  const utiles = new Set(n.piege ? B.simuler(n, n.solution).etapes.flatMap((e) => e.billes.map((b) => B.cle(b.x, b.y))) : []);
  if (i >= 53) for (const c of Object.keys(n.fixes).filter((c) => "rbvTQ".includes(n.fixes[c]) && (!n.piege || utiles.has(c))))
    if (gagnable({ ...n, fixes: { ...n.fixes, [c]: "#" } })) pb.push(`la porte ${c} n'est pas nécessaire`);
  // nouveautés d'après le 100 : chacune sert, et comme elle le doit
  const ou = (v) => Object.keys(n.fixes).find((c) => n.fixes[c] === v);
  const nb = (m) => gagnable(m);
  const avec = (c, v) => { const f = { ...n.fixes }; if (v) f[c] = v; else delete f[c]; return { ...n, fixes: f }; };
  for (const v of ["A", "a"]) { const c = ou(v); if (c && (nb(avec(c, "D")) || nb(avec(c, "G")))) pb.push("l'aiguillage ne sert pas comme aiguillage"); }
  { const c = ou("K"); if (c && nb(avec(c, null))) pb.push("le bouton à deux coups n'est pas nécessaire"); }
  { const c = ou("U"); if (c && nb(avec(c, "#"))) pb.push("la porte à un seul passage n'est pas nécessaire"); }
  for (const v of ["W", "M"]) { const c = ou(v); if (c && (nb(avec(c, null)) || nb(avec(c, v === "W" ? "D" : "G")))) pb.push("le portillon ne sert pas comme portillon"); }
  // nouveautés d'après le 200 : sans levier, sans canon… plus de solution ; à toi l'ordre : l'ordre de départ ne gagne jamais
  if (i >= 200) for (const [c, m] of S.variantes(n)) if ("LJjCcRF".includes(n.fixes[c]) && gagnable(m)) pb.push(`l'élément ${n.fixes[c]} en ${c} n'est pas nécessaire`);
  if (n.choix && gagnable({ ...n, ordre: B.COULEURS })) pb.push("à toi l'ordre : l'ordre de départ gagne");
  if (i >= 19 && k < 3) pb.push("moins de 3 pièces après le niveau 19");
  if (n.classe === "defi" && (k < 4 || !estDefi(i + 1))) pb.push("défi trop court ou mal placé");
  if (n.classe === "defi" && Object.values(B.simuler(n, []).raisons).includes("ok")) pb.push("défi : une bille tombe seule dans son trou");
  // vraie difficulté (Sébastien, 26/12) : régler les billes une par une, au plus court, ne doit presque jamais suffire
  const dur = n.classe === "defi" || M.DIFFICILES[i + 1];
  if (dur) { const { chance } = R.chanceSansReflechir(n); if (chance > (i < 50 ? .15 : .06)) pb.push(`trop simple : ${Math.round(chance * 100)} % de chances sans réfléchir`); }
  if (n.classe === "defi" && i >= 100 && R.chercher(n).solutions.length !== 1) pb.push("défi : il faut une seule solution");
  if (i < 10 && n.bleue) pb.push("deux billes avant le niveau 11");
  let sols = "";
  if (TOUT) { const r = R.chercher(n, n.stock, { limite: 2e7 }); sols = ` : ${r.solutions.length} solution(s)`; if (!r.solutions.length) pb.push("aucune solution"); }
  if (pb.length || TOUT) console.log(`${pb.length ? "✗" : "✓"} niveau ${i + 1}${n.nom ? " « " + n.nom + " »" : ""}${sols}${pb.length ? " — " + pb.join(", ") : ""}`);
  echecs += pb.length;
};
const t0 = Date.now();
// chaque niveau se contrôle seul : une tranche par cœur (TRANCHE=0, 1…), dans un autre processus
const mienne = (i) => i % CŒURS === +process.env.TRANCHE;
if (process.env.TRANCHE) {
  NIVEAUX.forEach((n, i) => { if (mienne(i)) verifier(n, i); });
  // le dessin : aucune bille ne traverse une pièce pleine, avec la solution et des poses au hasard (Sébastien, 28/12)
  NIVEAUX.forEach((n, i) => {
    const l = mienne(i) ? controler(n, i + 1) : [];
    if (!l.length) return;
    const x = l.sort((a, b) => b.de - a.de)[0]; echecs++;
    console.log(`✗ niveau ${i + 1} : la bille traverse « ${x.piece} » en ${x.case} à ${x.t} s (${x.de} case), pose ${JSON.stringify(x.pose)}`);
  });
  process.exitCode = echecs ? 1 : 0;
} else Promise.all(Array.from({ length: CŒURS }, (_, k) => new Promise((fin) => {
  spawn(process.execPath, process.argv.slice(1), { env: { ...process.env, TRANCHE: String(k) }, stdio: "inherit" }).on("close", (code) => { if (code !== 0) echecs++; fin(); });
}))).then(ensemble);

/** Ce qui se contrôle sur tous les niveaux à la fois, et les règles du moteur. */
function ensemble() {
console.log(`${NIVEAUX.length === TOTAL ? "✓" : "✗"} ${NIVEAUX.length} niveaux vérifiés, dessin des trajets compris (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
if (NIVEAUX.length !== TOTAL) echecs++;
// contre la montre : aux numéros prévus, un temps tenable, jamais à côté d'un défi
{
  const mal = NIVEAUX.map((n, i) => i + 1).filter((k) => { const n = NIVEAUX[k - 1];
    return (n.chrono || 0) !== (CHRONO[k]?.chrono || 0) || (n.classe === "chrono") !== !!n.chrono
      || (n.chrono && (n.chrono < (n.poses ? 8 : nbPieces(n) === 3 ? 10 : 15) || n.verte || [NIVEAUX[k - 2], NIVEAUX[k]].some((v) => v?.classe === "defi"))); });
  console.log(mal.length ? `✗ contre la montre : niveaux ${mal.join(", ")}` : `✓ contre la montre : ${NIVEAUX.filter((n) => n.chrono).length} niveaux`);
  if (mal.length) echecs++;
}
// chaque nouvelle pièce à côté de chaque autre, dans toutes les cases voisines (Sébastien, 28/12)
{
  const { essais, problemes } = rencontres(50);
  for (const x of problemes) console.log(`✗ ${x.paire} : ${x.de} case en ${x.case} à ${x.t} s, ${JSON.stringify({ niveau: x.niveau, pieces: x.pieces })}`);
  if (!problemes.length) console.log(`✓ rencontres entre les nouvelles pièces, le tremplin et les autres : ${essais} plateaux, aucune bille dans une case prise`);
  echecs += problemes.length;
}
// une fiche « Nouveau ! » par élément, au niveau où il apparaît pour la première fois
const vues = new Set();
const ELEMENTS = { "D": "fixe", "G": "fixe", "O": "bouton", "r": "porte", "b": "porte", "v": "porte", ">": "tapis", "<": "tapis", "E1": "tuyau",
  "P": "boutons", "Q": "boutons", "I": "inverseur", "A": "aiguillage", "a": "aiguillage", "K": "deuxcoups", "U": "unpassage", "W": "portillon", "M": "portillon",
  "L": "levier", "J": "levier", "j": "levier", "C": "canon", "c": "canon", "R": "coulisse", "F": "plomb" };
const FICHE_PIECE = { mur: "anticanon" };   // « mur » est déjà la fiche du mur de portes
NIVEAUX.forEach((n, i) => {
  const ici = new Set([...Object.values(n.fixes).map((v) => ELEMENTS[v]), ...Object.keys(n.stock).filter((t) => t !== "rampe").map((t) => FICHE_PIECE[t] || t),
    ...(n.poses || []).map((p) => p.type).filter((t) => t !== "rampe"), n.poses && (n.repare ? "reparer" : "orienter"), n.choix && "choix", n.verte && "verte", n.bleue && "ordre"].filter(Boolean));
  for (const f of n.fiches) vues.add(f);
  for (const e of ici) if (!vues.has(e)) { console.log(`✗ niveau ${i + 1} : « ${e} » apparaît sans fiche`); echecs++; vues.add(e); }
});
console.log("✓ chaque élément est expliqué à sa première apparition");
// plancher de difficulté : à partir du 20, jamais moins de 3 pièces (vérifié plus haut) ; pas deux difficiles de suite
if (NIVEAUX.some((n, i) => i && n.classe === "d" && NIVEAUX[i - 1].classe === "d")) { console.log("✗ deux niveaux difficiles de suite"); echecs++; } else console.log("✓ jamais deux niveaux difficiles de suite");
// la recherche rapide trouve les mêmes solutions minimales que la recherche complète
const cleSol = (s) => s.map((p) => p.x + "," + p.y + p.type[0] + p.d).sort().join(" ");
const memes = NIVEAUX.slice(0, 12).every((n) => {
  const tout = B.resoudre(n).map(cleSol), vite = B.resoudreVite(n).solutions.map(cleSol).sort();
  const minimales = tout.filter((a) => !tout.some((b) => b !== a && b.split(" ").every((p) => a.split(" ").includes(p)))).sort();
  return JSON.stringify(minimales) === JSON.stringify(vite);
});
console.log(`${memes ? "✓" : "✗"} recherche rapide = recherche complète`);
if (!memes) echecs++;
// la recherche exacte (recherche.cjs) aussi, sur des niveaux qui ont tous les éléments
const triees = (n, l) => JSON.stringify(R.minimales(n, l).map(cleSol).sort());
const exacte = [16, 23, 35, 47, 53, 59, 61, 71, 77, 85, 93, 100, 102, 105, 110].filter((i) => triees(NIVEAUX[i], R.chercher(NIVEAUX[i]).solutions) !== triees(NIVEAUX[i], B.resoudreVite(NIVEAUX[i]).solutions));
console.log(`${exacte.length ? "✗" : "✓"} recherche exacte = recherche du moteur${exacte.length ? " : niveaux " + exacte.map((i) => i + 1).join(", ") : ""}`);
if (exacte.length) echecs++;
// après le 100 : les nouvelles pièces partout, et souvent mélangées (Sébastien, 26/12)
const nouvelles = NIVEAUX.slice(100, 200).map((n) => new Set(Object.values(n.fixes).map((v) => ({ A: "A", a: "A", K: "K", U: "U", W: "W", M: "W" })[v]).filter(Boolean)).size);
const avecUne = nouvelles.filter((k) => k >= 1).length, avecDeux = nouvelles.filter((k) => k >= 2).length;
const varie = avecUne >= 65 && avecDeux >= 35;
console.log(`${varie ? "✓" : "✗"} niveaux 101 à 200 : ${avecUne} avec une nouvelle pièce, ${avecDeux} avec au moins deux`);
if (!varie) echecs++;
// 201 à 400 : tout se mélange (Sébastien, 28/12 : « il faut que tu mixes vraiment tout ce que tu as en stock »), et on passe de
// niveau en niveau : jamais deux niveaux durs de suite, un niveau simple juste après
{
  const suite = NIVEAUX.slice(200, 400), sortes = (n) => new Set([...Object.values(n.fixes).map((v) => ELEMENTS[v]), n.choix && "choix", n.repare && "reparer"].filter(Boolean));
  const neufs = suite.filter((n) => ["levier", "canon", "coulisse", "plomb", "choix", "reparer"].some((e) => sortes(n).has(e))).length, deux = suite.filter((n) => sortes(n).size >= 2).length;
  const absents = [...new Set(Object.values(ELEMENTS))].filter((e) => suite.filter((n) => sortes(n).has(e)).length < 8);
  const durs = suite.map((n, i) => ["d", "defi"].includes(n.classe) && i + 201).filter(Boolean), bien = neufs >= 90 && deux >= 100 && !absents.length && durs.every((n) => n % 10 === 0) && !suite.some((n, i) => i % 10 === 0 && n.classe !== "f");
  console.log(`${bien ? "✓" : "✗"} niveaux 201 à 400 : ${neufs} avec une nouveauté, ${deux} avec au moins deux éléments, ${durs.length} durs${absents.length ? ", trop rares : " + absents.join(", ") : ""}`);
  if (!bien) echecs++;
}
// 401 à 1000 : toutes les pièces mélangées (Sébastien, 30/12) : au moins deux éléments (sauf contre la montre et « tout est posé »),
// chaque paire d'éléments qui va ensemble présente, jamais deux tapis face à face (dessinés comme un seul), jamais deux fois le même niveau
{
  const suite = NIVEAUX.slice(400), pb = [];
  const sortes = (n) => [...new Set([...Object.values(n.fixes).map((v) => ELEMENTS[v]), n.verte && "verte", ...Object.keys(n.stock).filter((t) => t !== "rampe"), ...(n.poses || []).map((p) => p.type).filter((t) => t !== "rampe")].filter(Boolean))].sort();
  const paires = {}, nb = {};
  suite.forEach((n, i) => {
    const l = sortes(n), num = i + 401;
    if (l.length < (n.chrono || n.nom === "Tout est posé" ? 1 : 2)) pb.push(`${num} : trop peu d'éléments (${l})`);
    l.forEach((a, j) => { nb[a] = (nb[a] || 0) + 1; l.slice(j + 1).forEach((b) => (paires[a + "+" + b] = (paires[a + "+" + b] || 0) + 1)); });
    for (const [c, v] of Object.entries(n.fixes)) { const [x, y] = c.split(",").map(Number); if (v === ">" && n.fixes[B.cle(x + 1, y)] === "<") pb.push(`${num} : deux tapis face à face`); }
    if (["d", "defi"].includes(n.classe) !== (num % 10 === 0)) pb.push(`${num} : niveau dur mal placé`);
    if (num % 10 === 1 && n.classe !== "f") pb.push(`${num} : pas de niveau simple après le dur`);
  });
  const rares = [...new Set(Object.values(ELEMENTS))].filter((e) => (nb[e] || 0) < 25);
  if (rares.length) pb.push("trop rares : " + rares.join(", "));
  const forme = (n) => JSON.stringify([n.l, n.h, Object.entries(n.fixes).sort(), n.rouge, n.bleue, n.verte]), vus = new Map();
  NIVEAUX.forEach((n, i) => { const f = forme(n); if (vus.has(f)) pb.push(`${i + 1} : le même que le ${vus.get(f)}`); vus.set(f, i + 1); });
  for (const x of pb) console.log("✗ " + x);
  if (!pb.length) console.log(`✓ niveaux 401 à 1000 : ${Object.keys(paires).length} paires d'éléments différentes, aucun doublon`);
  echecs += pb.length;
}
// nouveaux éléments
const trajetDe = (n, p = []) => B.simuler({ l: 5, h: 5, fixes: {}, ...n }, p).etapes.map((e) => e.billes.map((b) => b.x + "," + b.y + (b.arret ? "!" + b.arret : "")).join("|")).join(" ");
for (const [nom, obtenu, attendu] of [
  ["porte de sa couleur : la bille passe", trajetDe({ fixes: { "1,2": "r" }, rouge: { depart: 1, arrivee: 1 } }), "1,-1 1,0 1,1 1,2 1,3 1,4 1,5"],
  ["porte d'une autre couleur : la bille s'arrête", trajetDe({ fixes: { "1,2": "r" }, bleue: { depart: 1, arrivee: 1 } }), "1,-1 1,0 1,1 1,1!porte"],
  ["tapis : poussée jusqu'au bout, puis chute", trajetDe({ fixes: { "1,1": ">", "2,1": ">" }, rouge: { depart: 1, arrivee: 3 } }), "1,-1 1,0 1,1 2,1 3,1 3,2 3,3 3,4 3,5"],
  ["tuyau : la bille ressort par l'autre bout", trajetDe({ fixes: { "0,1": "E1", "3,3": "S1" }, rouge: { depart: 0, arrivee: 3 } }), "0,-1 0,0 0,1 3,3 3,4 3,5"],
  ["tremplin : case d'arrivée prise, la bille reste dessus", trajetDe({ fixes: { "3,2": "#" }, rouge: { depart: 1, arrivee: 3 } }, [{ x: 1, y: 2, type: "tremplin", d: 1 }]), "1,-1 1,0 1,1 1,2 1,2!bloc"],
  ["tremplin : pas la place au-dessus, la bille reste dessus", trajetDe({ fixes: { "2,1": "#" }, rouge: { depart: 1, arrivee: 3 } }, [{ x: 1, y: 2, type: "tremplin", d: 1 }]), "1,-1 1,0 1,1 1,2 1,2!bloc"],
  ["tremplin : bloc au-dessus de l'arrivée, la bille reste dessus", trajetDe({ fixes: { "3,1": "#" }, rouge: { depart: 1, arrivee: 3 } }, [{ x: 1, y: 2, type: "tremplin", d: 1 }]), "1,-1 1,0 1,1 1,2 1,2!bloc"],
  ["tremplin : une rampe à l'arrivée reçoit la bille", trajetDe({ rouge: { depart: 0, arrivee: 3 } }, [{ x: 0, y: 2, type: "tremplin", d: 1 }, { x: 2, y: 2, type: "rampe", d: 1 }]), "0,-1 0,0 0,1 0,2 2,2 3,3 3,4 3,5"],
  ["tremplin : une rampe mal tournée à l'arrivée ne gêne qu'après le saut", trajetDe({ fixes: { "1,2": "#" }, rouge: { depart: 0, arrivee: 3 } }, [{ x: 0, y: 2, type: "tremplin", d: 1 }, { x: 2, y: 2, type: "rampe", d: -1 }]), "0,-1 0,0 0,1 0,2 2,2 2,2!bloc"],
  ["tremplin : une rampe sur le passage du saut l'empêche", trajetDe({ rouge: { depart: 0, arrivee: 3 } }, [{ x: 0, y: 2, type: "tremplin", d: 1 }, { x: 2, y: 1, type: "rampe", d: 1 }]), "0,-1 0,0 0,1 0,2 0,2!rampe"],
  ["tremplin sur la première ligne : la bille ne sort pas du cadre", trajetDe({ rouge: { depart: 1, arrivee: 3 } }, [{ x: 1, y: 0, type: "tremplin", d: 1 }]), "1,-1 1,0 1,0!mur"],
  ["tremplin : un tapis au-dessus l'empêche de sauter", trajetDe({ fixes: { "2,1": "<" }, rouge: { depart: 1, arrivee: 3 } }, [{ x: 1, y: 2, type: "tremplin", d: 1 }]), "1,-1 1,0 1,1 1,2 1,2!element"],
  ["tremplin : une trappe ouverte au-dessus le laisse sauter", trajetDe({ fixes: { "1,0": "O", "2,1": "T" }, rouge: { depart: 1, arrivee: 3 } }, [{ x: 1, y: 2, type: "tremplin", d: 1 }]), "1,-1 1,0 1,1 1,2 3,3 3,4 3,5"],
  ["tremplin : une porte à un seul passage ouverte le laisse sauter, puis se referme", trajetDe({ fixes: { "2,1": "U" }, rouge: { depart: 1, arrivee: 3 }, bleue: { depart: 2, arrivee: 2 } }, [{ x: 1, y: 2, type: "tremplin", d: 1 }]), "1,-1|2,-1 1,0|2,-1 1,1|2,-1 1,2|2,-1 3,3|2,-1 3,4|2,-1 3,5|2,-1 3,5|2,0 3,5|2,0!bloc"],
  ["tremplin : il saute à travers un bouton et l'enfonce", trajetDe({ fixes: { "2,1": "O", "4,2": "T" }, rouge: { depart: 1, arrivee: 3 }, bleue: { depart: 4, arrivee: 4 } }, [{ x: 1, y: 2, type: "tremplin", d: 1 }]).split(" ").at(-1), "3,5|4,5"],
  ["tremplin : il saute à travers la porte de la couleur de la bille", trajetDe({ fixes: { "2,1": "r" }, rouge: { depart: 1, arrivee: 3 } }, [{ x: 1, y: 2, type: "tremplin", d: 1 }]).split(" ").at(-1), "3,5"],
  ["tremplin : une porte d'une autre couleur l'empêche de sauter", trajetDe({ fixes: { "2,1": "b" }, rouge: { depart: 1, arrivee: 3 } }, [{ x: 1, y: 2, type: "tremplin", d: 1 }]).split(" ").at(-1), "1,2!porte"],
  ["tremplin : il retourne les rampes rayées en sautant à travers un levier", trajetDe({ fixes: { "2,1": "L", "3,3": "J" }, rouge: { depart: 1, arrivee: 2 } }, [{ x: 1, y: 2, type: "tremplin", d: 1 }]).split(" ").at(-1), "2,5"],
  ["tremplin : un portillon traversé en sautant se rabat derrière la bille", trajetDe({ fixes: { "2,1": "W" }, rouge: { depart: 1, arrivee: 3 }, bleue: { depart: 2, arrivee: 3 } }, [{ x: 1, y: 2, type: "tremplin", d: 1 }]).split(" ").at(-1), "3,5|3,5"],
  ["tremplin juste sous un tuyau : pas la place de sauter", trajetDe({ fixes: { "0,0": "E1", "1,1": "S1" }, rouge: { depart: 0, arrivee: 3 } }, [{ x: 1, y: 2, type: "tremplin", d: 1 }]).split(" ").at(-1), "1,2!element"],
  ["deux tremplins face à face : la bille s'arrête au lieu de rebondir sans fin", trajetDe({ rouge: { depart: 1, arrivee: 3 } }, [{ x: 1, y: 2, type: "tremplin", d: 1 }, { x: 3, y: 2, type: "tremplin", d: -1 }]).split(" ").at(-1), "1,2!boucle"],
  ["trappe ouverte : la bille y entre par le côté", trajetDe({ fixes: { "0,0": "O", "1,2": "T" }, rouge: { depart: 0, arrivee: 1 } }, [{ x: 0, y: 2, type: "rampe", d: 1 }]), "0,-1 0,0 0,1 0,2 1,3 1,4 1,5"],
  ["rampe de verre : elle se brise après une bille", trajetDe({ fixes: { "2,0": "G" }, rouge: { depart: 1, arrivee: 0 }, bleue: { depart: 2, arrivee: 1 } }, [{ x: 1, y: 1, type: "verre", d: -1 }]).split(" ").slice(-5).join(" "), "0,5|1,1 0,5|1,2 0,5|1,3 0,5|1,4 0,5|1,5"],
  ["bouton orange : il n'ouvre que la porte orange", B.simuler({ l: 3, h: 4, fixes: { "0,1": "P", "1,2": "Q", "2,2": "T" }, rouge: { depart: 0, arrivee: 0 }, bleue: { depart: 1, arrivee: 1 }, verte: { depart: 2, arrivee: 2 } }, []).arrets.verte || "", "trappe"],
  ["inverseur : il retourne les tapis", trajetDe({ fixes: { "1,1": "I", "1,2": ">" }, rouge: { depart: 1, arrivee: 0 } }), "1,-1 1,0 1,1 1,2 0,2 0,3 0,4 0,5"],
  ["levier : il retourne les rampes rayées pour la bille suivante", trajetDe({ fixes: { "0,1": "L", "3,2": "J" }, rouge: { depart: 0, arrivee: 0 }, bleue: { depart: 3, arrivee: 2 } }).split(" ").at(-1), "0,5|2,5"],
  ["rampe à levier : sans levier touché, elle garde son sens", trajetDe({ fixes: { "0,1": "L", "3,2": "J" }, bleue: { depart: 3, arrivee: 4 } }).split(" ").at(-1), "4,5"],
  ["canon : tout droit jusqu'à l'obstacle, puis chute", trajetDe({ fixes: { "0,1": "C", "3,1": "#" }, rouge: { depart: 0, arrivee: 2 } }), "0,-1 0,0 0,1 1,1 2,1 2,2 2,3 2,4 2,5"],
  ["canon : le mur du joueur l'arrête, la bille tombe devant", trajetDe({ fixes: { "0,1": "C" }, rouge: { depart: 0, arrivee: 3 } }, [{ x: 2, y: 1, type: "mur", d: 1 }]), "0,-1 0,0 0,1 1,1 1,2 1,3 1,4 1,5"],
  ["canon : une rampe n'arrête pas le tir, la bille s'y coince", trajetDe({ fixes: { "0,1": "C" }, rouge: { depart: 0, arrivee: 3 } }, [{ x: 2, y: 1, type: "rampe", d: 1 }]), "0,-1 0,0 0,1 1,1 1,1!tir"],
  ["mur : par le dessus, la bille reste posée dessus", trajetDe({ rouge: { depart: 1, arrivee: 1 } }, [{ x: 1, y: 2, type: "mur", d: 1 }]), "1,-1 1,0 1,1 1,1!brique"],
  ["bloc coulissant : poussé d'une case, il y reste", trajetDe({ fixes: { "1,1": "R", "2,1": "=" }, rouge: { depart: 0, arrivee: 1 }, bleue: { depart: 2, arrivee: 2 } }, [{ x: 0, y: 1, type: "rampe", d: 1 }]), "0,-1|2,-1 0,0|2,-1 0,1|2,-1 1,2|2,-1 1,3|2,-1 1,4|2,-1 1,5|2,-1 1,5|2,0 1,5|2,0!bloc"],
  ["bloc coulissant : par le dessus, il ne bouge pas", trajetDe({ fixes: { "1,1": "R", "2,1": "=" }, rouge: { depart: 1, arrivee: 1 } }), "1,-1 1,0 1,0!bloc"],
  ["bille de plomb : elle casse le bloc fissuré, la suivante passe", trajetDe({ fixes: { "1,2": "F" }, plomb: "rouge", rouge: { depart: 1, arrivee: 1 } }).split(" ").at(-1), "1,5"],
  ["bloc fissuré : une bille ordinaire s'arrête dessus", trajetDe({ fixes: { "1,2": "F" }, rouge: { depart: 1, arrivee: 1 } }), "1,-1 1,0 1,1 1,1!fissure"],
  ["à toi l'ordre : la verte part en premier", trajetDe({ ordre: ["verte", "rouge", "bleue"], rouge: { depart: 0, arrivee: 0 }, bleue: { depart: 1, arrivee: 1 }, verte: { depart: 2, arrivee: 2 } }).split(" ")[1], "0,-1|1,-1|2,0"],
  ["tremplin : saut par-dessus un bloc", trajetDe({ fixes: { "2,2": "#" }, rouge: { depart: 1, arrivee: 3 } }, [{ x: 1, y: 2, type: "tremplin", d: 1 }]), "1,-1 1,0 1,1 1,2 3,3 3,4 3,5"],
]) {
  console.log(`${obtenu === attendu ? "✓" : "✗"} ${nom}`);
  if (obtenu !== attendu) echecs++;
}
// Escalier : une case sur le côté et une vers le bas. Rien ne se traverse.
const essai = (x, fixes, d) => B.simuler({ l: 3, h: 3, fixes, rouge: { depart: x, arrivee: 0 } }, [{ x, y: 1, type: "rampe", d }]);
for (const [nom, obtenu, attendu] of [["bloc sur le côté", essai(0, { "1,1": "#" }, 1).arrets.rouge, "bloc"], ["bord", essai(0, {}, -1).arrets.rouge, "mur"],
  ["rampes côte à côte", essai(0, { "1,1": "G" }, 1).arrets.rouge, "rampe"], ["trappe sur le côté", essai(0, { "1,1": "T" }, 1).arrets.rouge, "trappe"],
  ["bloc à l'arrivée de la rampe", essai(0, { "1,2": "#" }, 1).arrets.rouge, "bloc"]]) {
  const bon = obtenu === attendu;
  console.log(`${bon ? "✓" : "✗"} ${nom} : la bille s'arrête`);
  if (!bon) echecs++;
}
const pas = essai(0, {}, 1).etapes.map((e) => e.billes[0].x + "," + e.billes[0].y).join(" ");
const escalier = pas === "0,-1 0,0 0,1 1,2 1,3";
console.log(`${escalier ? "✓" : "✗"} la rampe envoie la bille en diagonale`);
if (!escalier) echecs++;
process.exit(echecs ? 1 : 0);
}
