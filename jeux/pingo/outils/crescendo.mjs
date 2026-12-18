// PLUS UTILISÉ depuis 0.30.0 (monde 2 revenu au relief « parcours », bosses régulières) : gardé pour mémoire.
// Relief « crescendo » (plan.crescendo, monde 2) : un niveau enchaîne des figures de sauts (FIGURES, 0.29.0 : demande du
// propriétaire, « on s'ennuie, on a l'impression de toujours faire le même monde ») : escalier (1, 2, 3 puis 4 bosses
// survolées), cadence (4 sauts pareils), montagnes russes (petits bonds entre de courtes remontées), grand tremplin
// (une envolée au-dessus de 5 bosses), escalier à l'envers (3, 2, 1, 1). Chaque saut part d'une vraie bosse de
// décollage (montée raide : jamais de bosse « molle » qui fait partir à plat) et retombe dans une descente posée sur
// sa trajectoire (glisse parfaite → plus de vitesse).
// Le relief est posé au fur et à mesure en faisant jouer le geste enseigné (appuie dans les descentes, lâche
// ailleurs, ne pique pas) avec le moteur du jeu. La bosse cible est calculée pour un vol un peu moins rapide
// (tolerance) : plus lent, on retombe plus haut dans sa descente ; à pleine vitesse, plus bas.
//   plan.vmax : un nombre (la longueur du niveau vient du relief)
//   plan.crescendo : { figures: noms de FIGURES, descente: [min, max] (largeur de la descente cible), tolerance, graine }
import { createRequire } from "node:module";
const R = createRequire(import.meta.url)("./robots.cjs");
const { Pingo } = R;
const { SOUS_PAS } = Pingo;
const PENTE = 0.95;                                        // pente maximale (cosinus) des montées et descentes
const larg = (dy) => Math.abs(dy) * Math.PI / 2 / PENTE;   // largeur minimale d'une demi-vague de hauteur dy
// le geste enseigné, sans piqué, décidé par tranches de PAS_ENTREE (comme les appuis enregistrés que rejoue Plume)
const geste = (q) => q.p.ground && q.terrain.pente(q.p.x) < -0.02;
const PAR = Math.round(Pingo.PAS_ENTREE / Pingo.SOUS_PAS);
const avance = (q) => { if (Math.round(q.time / Pingo.SOUS_PAS) % PAR === 0) q.hold = geste(q); q.step(Pingo.SOUS_PAS); };
const DEBUG = !!process.env.DEBUG;

// Les figures (0.29.0, demande du propriétaire : « on s'ennuie, on a l'impression de toujours faire le même monde ») :
// chaque saut est [bosses survolées, chute (hauteur sous le décollage où le vol lent passe la crête cible), hauteur de
// la rampe de décollage, largeur de la descente cible], ou ["R", hauteur, largeur] : une remontée douce (l'élan
// s'estompe). Un niveau en enchaîne 2 à 6, jamais la même deux fois de suite (plans-niveaux.mjs). Les montagnes
// russes demandent de l'élan (jamais en premier) ; l'envers aussi.
export const FIGURES = {
  escalier: [[1, 220, 300], [2, 420, 300], [3, 780, 300], [4, 1250, 300]],      // chaque saut plus loin et plus haut
  cadence: [[1, 320, 300], [1, 320, 300], [1, 320, 300], [1, 320, 300]],   // tous pareils : le rythme
  russes: [["R", 600, 2400], ...Array.from({ length: 6 }, (_, i) => i % 2 ? ["R", 300, 1150] : [1, 110, 170, [380, 420]])],   // petits bonds rapides
  tremplin: [[1, 300, 300], [5, 1200, 420]],                                     // une énorme envolée au-dessus de 5 bosses
  envers: [[3, 1000, 300], [2, 600, 300], [1, 300, 260], [1, 160, 220]],        // de plus en plus courts
};

/** Points [x, y] (crêtes et creux en alternance) à partir de x = 0 ; .sauts : le détail des sauts posés. */
export function pointsCrescendo(plan) {
  const C = plan.crescendo, r = Pingo.aleatoire(C.graine ?? plan.graine + 13);
  const entre = ([a, b]) => a + (b - a) * r();
  const spec = { id: "crescendo", long: 99999, vmax: plan.vmax, poissonsFixes: [], eaux: [], graine: plan.graine,
    indulgence: plan.indulgence, vDepart: plan.vDepart, points: [[-1800, 300], [-900, 400], [0, 420]] };
  const g = Pingo.creerPartie({ niveau: spec, rejeu: true });
  const pts = g.terrain.pts;
  const pousser = (...l) => pts.push(...l.map((q) => ({ x: Math.round(q.x), y: Math.round(q.y) })));
  const dernier = () => pts[pts.length - 1];
  const sauts = [];
  let etat = g.sauver();       // situation du pingouin au début du dernier morceau posé
  // le geste enseigné, depuis etat, jusqu'à arret(q) (sur un terrain prolongé par une pente douce provisoire)
  const jouer = (arret, max = 30) => {
    const T = dernier();
    pts.push({ x: T.x + 9000, y: T.y - 3000 });
    g.restaurer(etat);
    const t0 = g.time;
    let ok = false;
    while (g.etat === "jeu" && g.time - t0 < max) { avance(g); if (arret(g)) { ok = true; break; } }
    pts.pop();
    return ok;
  };
  // vol libre (sans appuyer) depuis la situation e, jusqu'à l'atterrissage : point d'atterrissage
  const voler = (e, k = 1) => {
    g.restaurer(e);
    g.p.vx *= k; g.p.vy *= k;
    const traj = [];
    for (let i = 0; i < 240 * 8 && !g.p.ground && g.etat === "jeu"; i++) { g.hold = false; g.step(SOUS_PAS); if (i % 4 === 0) traj.push({ x: g.p.x, y: g.p.y, pente: g.p.vy / g.p.vx }); }
    return { x: g.p.x, y: g.p.y, traj };
  };
  const vitesse = () => Math.round(Math.hypot(g.p.vx, g.p.vy));

  /** Un saut qui passe k bosses : rampe de décollage, bosses survolées, bosse cible. Faux si pas de saut propre. */
  function saut(k, chute, rampe = 300, desc = C.descente) {
    const T = dernier(), n0 = pts.length;
    const Cd = { x: T.x + larg(rampe), y: T.y + rampe };
    pousser(Cd);
    // terrain provisoire très bas après le sommet : on vole sans rien toucher
    pts.push({ x: Cd.x + 9000, y: Cd.y - 8000 });
    g.restaurer(etat);
    let enVol = null;
    for (let t0 = g.time; g.time - t0 < 30 && g.etat === "jeu"; ) {
      avance(g);
      if (!g.p.ground && g.p.x > Cd.x - larg(rampe) * 0.7) { enVol = g.sauver(); break; }
      if (g.p.x > Cd.x + 60) break;
    }
    pts.pop();
    if (!enVol) { pts.length = n0; if (DEBUG) console.log(`  saut ${k} : pas de décollage`); return false; }
    const v0 = vitesse();
    const { traj } = (() => { pts.push({ x: Cd.x + 9000, y: Cd.y - 8000 }); const r = voler(enVol, C.tolerance); pts.pop(); return r; })();
    const yTraj = (x) => { for (let i = 1; i < traj.length; i++) if (traj[i].x >= x) return traj[i - 1].y + (traj[i].y - traj[i - 1].y) * (x - traj[i - 1].x) / (traj[i].x - traj[i - 1].x); return -1e9; };
    // crête cible : là où le vol lent est descendu de « chute » sous le décollage, 110 px sous lui
    const L = traj.find((q) => q.y < Cd.y - chute) || traj[traj.length - 1];
    const Cl = { x: L.x, y: L.y - (C.marge || 110) };
    // bosses survolées : k − 1 bosses régulières entre le décollage et la cible, bien sous le vol
    const pas = (Cl.x - Cd.x) / k;
    if (pas < (k === 1 ? 300 : 650)) { if (DEBUG) console.log(`  saut ${k} : bosses trop serrées (${Math.round(pas)})`); return retour(); }
    const milieu = [];
    let prec = Cd;
    for (let i = 1; i <= k; i++) {
      const xc = Cd.x + pas * i;
      // crêtes en escalier du décollage à la cible, toujours bien sous le vol
      const crete = i === k ? Cl : { x: xc, y: Math.min(yTraj(xc) - (C.degagement || 280), Cd.y + (Cl.y - Cd.y) * i / k) };
      // creux : assez profond pour faire une bosse, pas plus que ce que permettent deux pentes de PENTE
      const creuxY = Math.max(Math.min(prec.y, crete.y) - Math.min(C.creux || 250, rampe * 0.85), (prec.y + crete.y) / 2 - pas * PENTE / Math.PI * 0.98);
      if (creuxY > Math.min(prec.y, crete.y) - 40) { if (DEBUG) console.log(`  saut ${k} : pas la place pour une bosse`); return retour(); }
      let xm = prec.x + pas / 2;   // creux au milieu, déplacé si une des deux pentes serait trop raide
      xm = Math.max(xm, prec.x + larg(prec.y - creuxY)); xm = Math.min(xm, crete.x - larg(crete.y - creuxY));
      milieu.push({ x: xm, y: creuxY });
      if (i < k) milieu.push(crete);
      prec = crete;
    }
    for (let i = 0; i < milieu.length; i++) { const a = i ? milieu[i - 1] : Cd, b = milieu[i]; if (b.x - a.x < 100 || Math.abs(b.y - a.y) * Math.PI / 2 / (b.x - a.x) > 1.02) { if (DEBUG) console.log(`  saut ${k} : pente trop raide`, i, Math.round(b.x - a.x), Math.round(b.y - a.y), Math.round(pas)); return retour(); } }
    // descente cible (pente ≤ PENTE) assez longue pour que le vol à pleine vitesse y retombe aussi (aux 3/4 au plus)
    for (let w = entre(desc); w < 4000; w *= 1.1) {
      const Tl = { x: Cl.x + w, y: Cl.y - w * 2 * PENTE / Math.PI * 0.97 };
      pousser(...milieu, Cl, Tl);
      pts.push({ x: Tl.x + 9000, y: Tl.y - 3000 });
      const plein = voler(enVol), lent = voler(enVol, C.tolerance);
      pts.pop();
      if (DEBUG) console.log(`  saut ${k} : descente ${Math.round(w)}, retombe à ${Math.round(plein.x - Cl.x)} / ${Math.round(lent.x - Cl.x)} de la crête cible`);
      if (lent.x > Cl.x + 20 && plein.x > Cl.x + 20 && plein.x < Cl.x + 0.75 * w) {
        const haut = Math.round(Math.max(...plein.traj.map((q) => q.y)) - Cd.y);
        const sol = Math.round(Math.max(...plein.traj.map((q) => q.y - g.terrain.h(q.x))));
        sauts.push({ k, xDec: Math.round(Cd.x), v0, haut, sol, xAtt: Math.round(plein.x) });
        if (DEBUG) console.log(`  saut ${k} à ${Math.round(Cd.x)} : vitesse ${v0}, monte ${haut}, ${sol} au-dessus de la neige`);
        etat = enVol; jouer((q) => q.p.ground && q.p.x > plein.x + 10); etat = g.sauver();   // posé dans la descente cible
        return true;
      }
      pts.length = n0 + 1;
      if (lent.x <= Cl.x + 20) break;
    }
    return retour();
    function retour() { pts.length = n0; return false; }
  }
  // départ : une longue descente, puis les figures
  pousser({ x: 1000, y: -80 });
  jouer((q) => q.p.x > 700); etat = g.sauver();
  // les figures du niveau, l'une après l'autre (C.figures : noms de FIGURES)
  for (const nom of C.figures) {
    const F = FIGURES[nom];
    if (!F) throw new Error(`figure inconnue : ${nom}`);
    for (const [k, chute, rampe, desc] of F) if (k === "R") {
      // remontée douce : l'élan au-delà de la vitesse maximale s'estompe, les sauts suivants sont plus petits
      const T = dernier(); pousser({ x: T.x + rampe, y: T.y + chute });
      const xf = dernier().x - 300; jouer((q) => q.p.x > xf); etat = g.sauver();
      if (DEBUG) console.log(`  remontée : vitesse ${vitesse()}`);
    } else if (!saut(k, chute, rampe, desc)) {
      // pas de saut propre : une bosse ordinaire, et la figure s'arrête là
      const T = dernier(); pousser({ x: T.x + larg(220), y: T.y + 220 }, { x: T.x + larg(220) + 900, y: T.y - 60 });
      const xf = dernier().x - 500; jouer((q) => q.p.ground && q.p.x > xf); etat = g.sauver();
      if (DEBUG) console.log(`  ${nom} : saut de ${k} bosse(s) remplacé par une bosse`);
      break;
    }
    if (DEBUG) console.log(`${nom} jusqu'à ${dernier().x}`);
  }
  pousser({ x: dernier().x + 900, y: dernier().y + 60 });
  const sortie = pts.filter((q) => q.x >= 0).map((q) => [q.x, q.y]);
  return Object.assign(sortie, { sauts });
}
