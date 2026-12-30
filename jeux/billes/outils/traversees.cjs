// Contrôle du dessin : une bille ne traverse jamais une pièce pleine (Sébastien, 28/12 : « une porte fermée et qu'on puisse
// passer au travers »). On rejoue le mouvement affiché (trajet.js) image par image, et on mesure de combien la bille entre
// dans chaque pièce telle qu'elle est dessinée à ce moment-là. Les boutons, le levier, l'inverseur et sa propre porte se traversent.
const B = require("../moteur.js"), T = require("../trajet.js");
const TOLERANCE = .05;                     // en cases : une bille posée touche sa pièce, sans y entrer
const PAS = .01;                           // en secondes

/** Les traversées visibles quand on lâche les billes : [{ piece, case, t, de }] (la pire par pièce). */
function traversees(niveau, pieces) {
  const r = B.simuler(niveau, pieces), tr = T.trajet(niveau, r, pieces), E = r.etapes, pires = new Map();
  const couleurs = B.COULEURS.filter((c) => niveau[c]), tubes = B.tuyaux(niveau);
  const cases = [...Object.entries(niveau.fixes || {}), ...pieces.map((p) => [B.cle(p.x, p.y), p])].map(([k, f]) => [k, ...k.split(",").map(Number), f]);
  const coulissants = cases.filter(([, , , f]) => f === "R");
  for (let t = 0; t < tr.duree; t += PAS) {
    const q = tr.a(t);
    if (q.fin) break;
    const e = E[q.k], z = E[q.k + 1], vue = T.aspect(tr.etats, t);
    const i = e.billes.findIndex((a, j) => a.x !== z.billes[j].x || a.y !== z.billes[j].y || a.arret !== z.billes[j].arret);
    if (i < 0) continue;
    const b = q.billes[i], noter = (piece, k, de) => { if (de > TOLERANCE && de > (pires.get(piece + k)?.de || 0)) pires.set(piece + k, { piece, case: k, t: +t.toFixed(2), de: +de.toFixed(2) }); };
    const de = B.cle(e.billes[i].x, e.billes[i].y), vers = B.cle(z.billes[i].x, z.billes[i].y);
    coulissants.forEach(([k, x, y], j) => noter("bloc coulissant", k, T.plaque(b, vue.bloc(j, x), y)));   // là où il est dessiné
    for (const [k, x, y, f] of cases) {
      if (Math.abs(b.x - x) > 1.3 || Math.abs(b.y - y) > 1.3) continue;
      if (typeof f === "object") {
        if (f.type === "tremplin") noter("tremplin", k, T.pente(b, x, y, f.d, .4, -.05, .02));
        else if (f.type === "mur") noter("mur", k, T.plaque(b, x, y));
        else if (f.type === "bascule") noter("bascule", k, T.pente(b, x, y, vue.bascule(k)));
        else if (!vue.cassee(k)) noter(f.type, k, T.pente(b, x, y, f.d));
      } else if (f === "#") noter("bloc", k, T.plaque(b, x, y));
      else if (f === "F") { if (vue.brise(k) < 0) noter("bloc fissuré", k, T.plaque(b, x, y)); }
      else if (f === "J" || f === "j") noter("rampe à levier", k, T.pente(b, x, y, (f === "J" ? 1 : -1) * vue.penche));
      else if (f === "C" || f === "c") { if (k !== de && k !== vers) noter("canon", k, T.boite(b, x, y, .42, -.45, .4)); }   // elle y entre et en sort
      else if (f === "T" || f === "Q") { if ((f === "T" ? vue.violette : vue.orange) < 1) noter("porte à cadenas", k, T.plaque(b, x, y)); }
      else if (f === "U") { if (vue.ferme(k) > 0) noter("porte à un seul passage", k, T.planches(b, x, y)); }
      else if (f === "W" || f === "M") { if (vue.rabattu(k) > 0) noter("portillon", k, T.pente(b, x, y, f === "W" ? 1 : -1)); }
      else if (f === "D" || f === "G") noter("rampe vissée", k, T.pente(b, x, y, f === "D" ? 1 : -1));
      else if (f === "A" || f === "a") noter("aiguillage", k, T.pente(b, x, y, vue.bascule(k)));
      else if (f[0] === "S") { if (k !== de && k !== vers) noter("sortie de tuyau", k, T.boite(b, x, y, .3, -.3, .3)); }
      else if (f === "<" || f === ">") noter("tapis", k, T.boite(b, x, y, .5, .25, .47));
      else if (B.PORTE[f] && B.PORTE[f] !== couleurs[i]) noter("porte de couleur", k, T.boite(b, x, y, .42, -.08, .08));
    }
    if ((niveau.fixes[B.cle(e.billes[i].x, e.billes[i].y)] || "")[0] !== "E") for (const k of tubes.corps) { const [x, y] = k.split(",").map(Number); noter("tuyau", k, T.boite(b, x, y, .3, -.3, .3)); }
    q.billes.forEach((a, j) => { if (j !== i && a.y > -.5 && !e.billes[j].fini) noter("bille", couleurs[j], 2 * T.RAYON - Math.hypot(a.x - b.x, a.y - b.y)); });
    if (b.y > -.4) noter("bord", "", Math.max(T.RAYON - .5 - b.x, b.x - (niveau.l - .5 - T.RAYON)));
  }
  // une bille ni tombée ni arrêtée : elle rebondirait sans fin
  E.at(-1).billes.forEach((b, i) => { if (!b.fini && !b.arret) pires.set("boucle" + i, { piece: "mouvement sans fin", case: B.cle(b.x, b.y), t: 0, de: 9 }); });
  return [...pires.values()];
}

/** Des poses au hasard (toujours les mêmes), souvent ratées : le joueur en essaie beaucoup avant la bonne. Une pièce sur
 *  deux va à sa place de la solution, pour que les billes aillent loin. */
function posesAuHasard(niveau, combien, graine) {
  let g = graine;
  const hasard = () => (g = (g * 1103515245 + 12345) % 2147483648) / 2147483648;
  // machine à réparer : les pièces peuvent aller partout, comme dans un niveau ordinaire
  const libres = B.casesLibres(niveau).map(([x, y]) => B.cle(x, y));
  if (niveau.poses && !niveau.repare) return Array.from({ length: combien }, () => niveau.poses.map((p) => ({ ...p, d: hasard() < .5 ? 1 : -1 })));
  return Array.from({ length: combien }, () => {
    const prises = new Set();
    return niveau.solution.map((s) => {
      let k = B.cle(s.x, s.y);
      if (hasard() < .5 || prises.has(k)) do k = libres[Math.floor(hasard() * libres.length)]; while (prises.has(k));
      prises.add(k);
      const [x, y] = k.split(",").map(Number);
      return { x, y, type: s.type, d: hasard() < .5 || s.type === "mur" ? 1 : -1 };
    });
  });
}

/** Un niveau : sa solution et `combien` poses au hasard. → [{ piece, case, t, de, pose }] */
function controler(niveau, numero, combien = 25) {
  return [niveau.solution, ...posesAuHasard(niveau, combien, 7919 * numero)].flatMap((pose) => traversees(niveau, pose).map((x) => ({ ...x, pose })));
}
/** Rencontres entre pièces : chaque nouvel élément (après le 200) à côté de chaque autre, dans toutes les cases voisines, avec
 *  des pièces du joueur autour et des billes venues de partout (Sébastien, 28/12 : « vérifie bien les interactions entre les
 *  nouvelles pièces et les anciennes »). Pareil pour le tremplin ("~"), depuis qu'il saute à travers les boutons (30/12). → { essais, problemes: [{ paire, …}] } */
const NEUFS = ["L", "J", "C", "R", "F"], AUTRES = ["#", "T", "Q", "O", "P", "D", "G", "r", "b", ">", "<", "E1", "I", "A", "a", "K", "U", "W", "M", "L", "J", "j", "C", "c", "R", "F"];
function rencontres(parPaire = 60, graine = 20281228) {
  let g = graine, essais = 0;
  const hasard = () => (g = (g * 1103515245 + 12345) % 2147483648) / 2147483648, ent = (n) => Math.floor(hasard() * n), pires = new Map();
  const l = 6, h = 6, voisins = [];
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (dx || dy) voisins.push([dx, dy]);
  const mettre = (f, x, y, v) => {                     // le bloc coulissant a sa rainure, le tuyau sa sortie ; faux si pas la place
    const autour = v === "R" ? [[x + (hasard() < .5 ? 1 : -1), y, "="]] : v === "E1" ? [[x + (hasard() < .5 ? 1 : -1), y + 1, "S1"]] : [];
    if ([[x, y], ...autour].some(([a, b]) => a < 0 || a >= l || b < 0 || b >= h || f[B.cle(a, b)])) return false;
    f[B.cle(x, y)] = v; for (const [a, b, w] of autour) f[B.cle(a, b)] = w;
    return true;
  };
  for (const v of [...NEUFS, "~"]) for (const w of AUTRES) for (let k = 0; k < parPaire; k++) {
    const f = {}, [dx, dy] = voisins[k % voisins.length], x = 1 + ent(4), y = 1 + ent(4);
    if ((v !== "~" && !mettre(f, x, y, v)) || !mettre(f, x + dx, y + dy, w) || (v === "~" && f[B.cle(x, y)])) continue;
    if (v === "J" || w === "J" || w === "j") mettre(f, ent(l), ent(h), "L");
    if ("TQ".includes(w)) mettre(f, ent(l), ent(h), w === "T" ? "O" : "P");
    const n = { l, h, fixes: f, stock: {} }, cols = [0, 1, 2, 3, 4, 5].sort(() => hasard() - .5), pieces = [];
    B.COULEURS.forEach((c, i) => (n[c] = { depart: i < 2 ? Math.max(0, Math.min(5, x + ent(3) - 1)) : cols[0], arrivee: 0 }));
    if (hasard() < .5) n.plomb = B.COULEURS[ent(3)];
    if (B.tuyaux(n).corps.size && [...B.tuyaux(n).corps].some((c) => f[c])) continue;
    const libres = B.casesLibres(n).filter(([a, b]) => v !== "~" || a !== x || b !== y).sort(() => hasard() - .5).slice(0, 7);
    if (v === "~") { if (B.tuyaux(n).corps.has(B.cle(x, y))) continue; pieces.push({ x, y, type: "tremplin", d: hasard() < .5 ? 1 : -1 }); }
    for (const [a, b] of libres) pieces.push({ x: a, y: b, type: B.TYPES[ent(5)], d: hasard() < .5 ? 1 : -1 });
    essais++;
    for (const t of traversees(n, pieces)) { const c = `${v} près de ${w} : ${t.piece}`; if (!(pires.get(c)?.de >= t.de)) pires.set(c, { paire: c, ...t, niveau: n, pieces }); }
  }
  return { essais, problemes: [...pires.values()] };
}
module.exports = { rencontres, traversees, posesAuHasard, controler };
