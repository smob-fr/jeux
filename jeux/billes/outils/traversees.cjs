// Contrôle du dessin : une bille ne traverse jamais une pièce pleine (Sébastien, 28/12 : « une porte fermée et qu'on puisse
// passer au travers »). On rejoue le mouvement affiché (trajet.js) image par image, et on mesure de combien la bille entre
// dans chaque pièce telle qu'elle est dessinée à ce moment-là. Les boutons, l'inverseur et sa propre porte se traversent.
const B = require("../moteur.js"), T = require("../trajet.js");
const TOLERANCE = .05;                     // en cases : une bille posée touche sa pièce, sans y entrer
const PAS = .01;                           // en secondes

/** Les traversées visibles quand on lâche les billes : [{ piece, case, t, de }] (la pire par pièce). */
function traversees(niveau, pieces) {
  const r = B.simuler(niveau, pieces), tr = T.trajet(niveau, r, pieces), E = r.etapes, pires = new Map();
  const couleurs = B.COULEURS.filter((c) => niveau[c]), tubes = B.tuyaux(niveau);
  const cases = [...Object.entries(niveau.fixes || {}), ...pieces.map((p) => [B.cle(p.x, p.y), p])].map(([k, f]) => [k, ...k.split(",").map(Number), f]);
  for (let t = 0; t < tr.duree; t += PAS) {
    const q = tr.a(t);
    if (q.fin) break;
    const e = E[q.k], z = E[q.k + 1], vue = T.aspect(tr.etats, t);
    const i = e.billes.findIndex((a, j) => a.x !== z.billes[j].x || a.y !== z.billes[j].y || a.arret !== z.billes[j].arret);
    if (i < 0) continue;
    const b = q.billes[i], noter = (piece, k, de) => { if (de > TOLERANCE && de > (pires.get(piece + k)?.de || 0)) pires.set(piece + k, { piece, case: k, t: +t.toFixed(2), de: +de.toFixed(2) }); };
    for (const [k, x, y, f] of cases) {
      if (Math.abs(b.x - x) > 1.3 || Math.abs(b.y - y) > 1.3) continue;
      if (typeof f === "object") {
        if (f.type === "tremplin") noter("tremplin", k, T.pente(b, x, y, f.d, .4, -.05, .02));
        else if (f.type === "bascule") noter("bascule", k, T.pente(b, x, y, vue.bascule(k)));
        else if (!vue.cassee(k)) noter(f.type, k, T.pente(b, x, y, f.d));
      } else if (f === "#") noter("bloc", k, T.plaque(b, x, y));
      else if (f === "T" || f === "Q") { if ((f === "T" ? vue.violette : vue.orange) < 1) noter("porte à cadenas", k, T.plaque(b, x, y)); }
      else if (f === "U") { if (vue.ferme(k) > 0) noter("porte à un seul passage", k, T.planches(b, x, y)); }
      else if (f === "W" || f === "M") { if (vue.rabattu(k) > 0) noter("portillon", k, T.pente(b, x, y, f === "W" ? 1 : -1)); }
      else if (f === "D" || f === "G") noter("rampe vissée", k, T.pente(b, x, y, f === "D" ? 1 : -1));
      else if (f === "A" || f === "a") noter("aiguillage", k, T.pente(b, x, y, vue.bascule(k)));
      else if (f === "<" || f === ">") noter("tapis", k, T.boite(b, x, y, .5, .25, .47));
      else if (B.PORTE[f] && B.PORTE[f] !== couleurs[i]) noter("porte de couleur", k, T.boite(b, x, y, .42, -.08, .08));
    }
    if ((niveau.fixes[B.cle(e.billes[i].x, e.billes[i].y)] || "")[0] !== "E") for (const k of tubes.corps) { const [x, y] = k.split(",").map(Number); noter("tuyau", k, T.boite(b, x, y, .3, -.3, .3)); }
    q.billes.forEach((a, j) => { if (j !== i && a.y > -.5 && !e.billes[j].fini) noter("bille", couleurs[j], 2 * T.RAYON - Math.hypot(a.x - b.x, a.y - b.y)); });
    if (b.y > -.4) noter("bord", "", Math.max(T.RAYON - .5 - b.x, b.x - (niveau.l - .5 - T.RAYON)));
  }
  return [...pires.values()];
}

/** Des poses au hasard (toujours les mêmes), souvent ratées : le joueur en essaie beaucoup avant la bonne. Une pièce sur
 *  deux va à sa place de la solution, pour que les billes aillent loin. */
function posesAuHasard(niveau, combien, graine) {
  let g = graine;
  const hasard = () => (g = (g * 1103515245 + 12345) % 2147483648) / 2147483648;
  const libres = B.casesLibres(niveau).map(([x, y]) => B.cle(x, y));
  if (niveau.poses) return Array.from({ length: combien }, () => niveau.poses.map((p) => ({ ...p, d: hasard() < .5 ? 1 : -1 })));
  return Array.from({ length: combien }, () => {
    const prises = new Set();
    return niveau.solution.map((s) => {
      let k = B.cle(s.x, s.y);
      if (hasard() < .5 || prises.has(k)) do k = libres[Math.floor(hasard() * libres.length)]; while (prises.has(k));
      prises.add(k);
      const [x, y] = k.split(",").map(Number);
      return { x, y, type: s.type, d: hasard() < .5 ? 1 : -1 };
    });
  });
}

/** Un niveau : sa solution et `combien` poses au hasard. → [{ piece, case, t, de, pose }] */
function controler(niveau, numero, combien = 25) {
  return [niveau.solution, ...posesAuHasard(niveau, combien, 7919 * numero)].flatMap((pose) => traversees(niveau, pose).map((x) => ({ ...x, pose })));
}
module.exports = { traversees, posesAuHasard, controler };
