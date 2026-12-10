// Relief « parcours » (plan.parcours, 10/12) : demande du propriétaire. Des bosses de forme sinusoïdale
// semblable (hauteur et largeur qui varient légèrement, rien d'extrême), posées sur un parcours dont
// l'altitude varie : des pentes qui descendent sur plusieurs bosses (la neige s'éloigne sous le pingouin, un
// saut passe plusieurs bosses et retombe dans une descente raide), des replats et des remontées (sauts plus
// courts). La vitesse reste plafonnée (vmax du niveau).
//   plan.parcours : { amplitude: [min, max] (demi-hauteur des bosses), demi: [min, max] (demi-largeur),
//     troncons: [[nombre de bosses, pente du parcours], …] ou { descente: [nb min, nb max, pente min, pente max],
//     replat: […], remontee: […] } tirés au hasard, graine (sinon celle du niveau), altitude [min, max] }
import { createRequire } from "node:module";
const R = createRequire(import.meta.url)("./robots.cjs");
const { Pingo } = R;
const { PX_PER_M } = Pingo;

/** Points [x, y] (crêtes et creux en alternance) à partir de x = 0. */
export function pointsParcours(plan) {
  const C = plan.parcours, r = Pingo.aleatoire(C.graine ?? plan.graine + 11);
  const entre = ([a, b]) => a + (b - a) * r();
  const finX = plan.long * PX_PER_M;
  const pts = [[0, 420]];
  if (C.plateau) pts.push([C.plateau, 405]);
  let x = pts[pts.length - 1][0], base = 420 - C.amplitude[1];   // altitude du parcours (milieu des bosses)
  // tronçons : donnés, ou tirés au hasard (descente, puis replat ou remontée, et ainsi de suite)
  const troncons = C.troncons ? C.troncons.slice() : [];
  const tirer = (t) => [Math.round(entre([t[0], t[1]])), entre([t[2], t[3]])];
  let k = 0;
  while (x < finX - 1500) {
    // altitude bornée (C.altitude [min, max] autour du départ) : trop bas, on remonte ; trop haut, on descend
    const [amin, amax] = C.altitude || [-900, 500];
    const type = base < amin ? C.remontee : base > amax ? C.descente : k % 2 === 0 ? C.descente : r() < 0.5 ? C.replat : C.remontee;
    k++;
    let [nb, pente] = troncons.length ? troncons.shift() : tirer(type);
    for (let i = 0; i < nb && x < finX - 1500; i++) {
      const A = entre(C.amplitude), w1 = entre(C.demi), w2 = entre(C.demi);
      // creux puis crête ; largeur au moins celle d'une pente de 1 (45°)
      // largeur assez grande pour que la demi-vague ne dépasse pas une pente de 1 (le point bouge avec la largeur)
      const largeur = (w, y0, dy) => { let W = w; for (let it = 0; it < 6; it++) W = Math.max(w, Math.abs(y0 - (base + pente * W + dy)) * Math.PI / 2 + 2); return W; };
      const W1 = largeur(w1, pts[pts.length - 1][1], -A);
      x += W1; base += pente * W1;
      pts.push([Math.round(x), Math.round(base - A)]);
      const W2 = largeur(w2, base - A, A);
      x += W2; base += pente * W2;
      pts.push([Math.round(x), Math.round(base + A)]);
    }
  }
  pts.push([Math.round(x + 900), Math.round(base - 60)]);   // dernière descente vers l'arrivée
  return pts;
}
