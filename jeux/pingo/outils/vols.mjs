// Relief « grands vols » (plan.vols, 10/12) : demande du propriétaire, des glisses « satisfaisantes » : même
// sans décollage parfait, on passe par-dessus plusieurs bosses, on retombe dans une descente, et on repart
// pour un nouveau grand vol.
//
// Le relief est posé au fur et à mesure en faisant jouer un éventail de joueurs imparfaits
// (outils/eventail.mjs : le bon joueur, le geste enseigné avec 0,1 ou 0,2 s de retard, le débutant…) :
//   1. élan : une longue descente jusqu'à un creux, puis la bosse de décollage (montée ronde) ;
//   2. on fait voler tous les joueurs de l'éventail depuis cette bosse, au-dessus d'un sol provisoire très bas,
//      et on garde le vol le plus bas (l'enveloppe basse de l'éventail) ;
//   3. sous ce vol, des petites bosses en escalier : sommet au moins `marge` px sous le vol le plus bas (même un
//      décollage faible passe au-dessus), montée courte, longue descente (un vol qui retombe court retombe dans
//      une descente) ;
//   4. une longue descente finale, qui va au-delà du point de chute du vol le plus long, et sert d'élan pour le
//      grand vol suivant.
// Tout reste en vagues : sommets et creux ronds (demi-vagues en cosinus), pente jamais au-delà de ~1.
import { createRequire } from "node:module";
import { JOUEURS, jouerJoueur } from "./eventail.mjs";
const R = createRequire(import.meta.url)("./robots.cjs");
const { Pingo } = R;
const { PX_PER_M } = Pingo;

const PENTE = 1;
const larg = (dy, min) => Math.max(min, Math.abs(dy) * Math.PI / 2 / PENTE);   // largeur d'une demi-vague

/**
 * plan.vols : { petites: [min, max] petites bosses par grand vol, marge (px sous le vol le plus bas),
 *   hautDecollage: [min, max], creux: [min, max] (creux de l'élan), petite: { haut: [min, max] (hauteur au-dessus
 *   de son creux), montee: [min, max], descente: [min, max] }, plateau (départ doux) }
 * Renvoie les points [x, y] du relief à partir de x = 0 (le départ).
 */
export function pointsVols(plan, { journal = () => {} } = {}) {
  const V = plan.vols, r = Pingo.aleatoire(plan.graine + 7);
  const entre = ([a, b]) => a + (b - a) * r();
  const finX = plan.long * PX_PER_M;
  const pts = [[0, 420]];
  if (V.plateau) pts.push([V.plateau, 405]);
  const dernier = () => pts[pts.length - 1];
  const pousser = (x, y) => pts.push([Math.round(x), Math.round(y)]);
  // départ : une bosse normale pour prendre le rythme
  { const [x, y] = dernier(); const c = entre([60, 120]); pousser(x + larg(y - c, 650), c); pousser(dernier()[0] + 600, 380); }
  const niveauSimu = (extra) => ({ id: "construction", long: plan.long, vmax: plan.vmax, poissonsFixes: [], eaux: [], graine: plan.graine,
    points: [[-1800, 300], [-900, 400], ...pts, ...extra] });
  let n = 0;
  while (dernier()[0] < finX - 4500) {
    n++;
    // 1. élan et bosse de décollage
    {
      const H = entre(V.hautDecollage);
      if (n === 1) { const [x, y] = dernier(), c0 = entre(V.creux); pousser(x + larg(y - c0, entre([850, 1000])), c0); }
      const c = dernier()[1];
      pousser(dernier()[0] + larg(H - c, entre([600, 700])), H);
    }
    const crete = dernier();
    // 2. vols de l'éventail au-dessus d'un sol provisoire : une première descente, puis un gouffre
    const d1 = [crete[0] + 450, crete[1] - 200];
    const simu = niveauSimu([d1, [d1[0] + 6000, -6000]]);
    const vols = [];
    for (const [nom, fab] of Object.entries(JOUEURS)) {
      const j = jouerJoueur(simu, fab());
      // le vol qui part de cette bosse (décollage dans sa montée ou au sommet)
      // (un petit bond dans la montée, retombé avant le sommet, ne compte pas : on veut le vol qui passe le sommet)
      const tr = j.traj, v = j.vols.find((q) => q.x0 > crete[0] - 500 && q.x0 < crete[0] + 120 && q.x1 > crete[0] + 200);
      if (!v) { journal(`  vol ${n} : ${nom} ne s'envole pas de la bosse`); continue; }
      vols.push({ nom, x0: v.x0, x1: v.x1, pts: tr.filter(([x]) => x >= v.x0 && x <= v.x1) });
    }
    const bas = (x) => {   // enveloppe basse de l'éventail
      let m = Infinity;
      for (const v of vols) {
        const P = v.pts;
        for (let i = 1; i < P.length; i++) if (P[i][0] >= x) { m = Math.min(m, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * (x - P[i - 1][0]) / (P[i][0] - P[i - 1][0])); break; }
      }
      return m;
    };
    // 3. petites bosses en escalier sous le vol le plus bas
    const nb = Math.round(entre(V.petites));
    let creux = null;
    for (let k = 0; k < nb; k++) {
      const [x, y] = dernier();
      const montee = entre(V.petite.montee), descente = entre(V.petite.descente), haut = entre(V.petite.haut);
      // sommet de la petite bosse : sous le vol le plus bas, plus bas que le sommet précédent
      const xs = x + descente + montee;
      const ys = Math.min(bas(xs) - V.marge, y - 40);
      // (pas sous le plancher : le vol le plus bas serait déjà retombé, on passe à la descente finale)
      if (ys < V.plancher) { journal(`  vol ${n} : ${k} petites bosses seulement (le vol le plus bas retombe)`); break; }
      const yc = ys - haut;
      pousser(x + larg(y - yc, descente), yc);
      pousser(dernier()[0] + larg(ys - yc, montee), ys);
      creux = yc;
    }
    // 4. longue descente finale, au-delà du point de chute du vol le plus long (sur le sol provisoire, on
    //    regarde où chaque vol passe sous le sommet de la dernière petite bosse moins la moitié de la descente)
    const [xs, ys] = dernier();
    const c = entre(V.creux);
    const ouTombe = Math.max(...vols.map((v) => { const q = v.pts.find(([x, y]) => x > xs && y < (ys + c) / 2); return q ? q[0] : xs; }));
    pousser(Math.max(xs + larg(ys - c, 800), ouTombe + 350), c);
    journal(`  vol ${n} : décollage ${Math.round(crete[0])} (${crete[1]}), ${nb} petites bosses (creux ${Math.round(creux)}), descente finale (élan du vol suivant) jusqu'à ${dernier()[0]} ; vols : ${vols.map((v) => v.nom).join(", ")}`);
  }
  // fin : une dernière descente vers l'arrivée
  { const [x, y] = dernier(); pousser(x + larg(y + 40, 900), -40); }
  return pts;
}
